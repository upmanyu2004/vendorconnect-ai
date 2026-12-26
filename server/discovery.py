"""Public sources and conservative US contract eligibility checks."""

from datetime import date, timedelta
import re
import html
from bs4 import BeautifulSoup

SPENDING = "https://api.usaspending.gov/api/v2/search/spending_by_award/"
TERMS = [
    "IT STAFFING",
    "IT STAFF AUGMENTATION",
    "INFORMATION TECHNOLOGY STAFFING",
    "IT CONTRACTOR SUPPORT",
    "IT SERVICES STAFFING",
    "INFORMATION TECHNOLOGY STAFF AUGMENTATION",
    "SOFTWARE DEVELOPMENT SUPPORT",
]


def award_query():
    end = date.today()
    return {
        "filters": {
            "time_period": [
                {
                    "start_date": (end - timedelta(days=180)).isoformat(),
                    "end_date": end.isoformat(),
                }
            ],
            "award_type_codes": ["A", "B", "C", "D"],
            "naics_codes": {
                "require": ["561320", "541511", "541512", "541513", "541519"]
            },
            "keywords": TERMS,
            "recipient_locations": [{"country": "USA"}],
        },
        "fields": [
            "Award ID",
            "Recipient Name",
            "Description",
            "Award Amount",
            "Start Date",
            "End Date",
        ],
        "sort": "Start Date",
        "order": "desc",
        "limit": 60,
    }


def federal_leads(data):
    today = date.today().isoformat()
    seen = set()
    for row in data["results"]:
        name = (row.get("Recipient Name") or "").strip()
        key = row.get("generated_internal_id", "")
        if (
            not name
            or name.casefold() in seen
            or not re.fullmatch(r"CONT_AWD_[\w.-]+", key)
        ):
            continue
        if (
            not (row.get("Start Date") or "9999")
            <= today
            <= (row.get("End Date") or "")
        ):
            continue
        desc = row.get("Description") or ""
        if not any(term in " ".join(desc.upper().split()) for term in TERMS):
            continue
        seen.add(name.casefold())
        yield dict(
            kind="vendor",
            company=name,
            type="Prime vendor",
            url="https://www.usaspending.gov/award/" + key,
            notes=f"Federal IT award {row['Award ID']} · period ending {row['End Date']}. {desc[:800]}\nThis source does not establish a staffing agreement or C2C eligibility. Verify before outreach.",
        )


C2C = r"\b(?:c[\s-]?2[\s-]?c|corp(?:oration)?[ -]to[ -]corp(?:oration)?)\b"
REJECT = (
    r"(?:\bno\b|\bnot\b|cannot|unable|won['’]t|doesn['’]t|exclude[ds]?|without|unavailable|ineligible)[^.!?\n]{0,105}"
    + C2C
    + "|"
    + C2C
    + r".{0,18}(?:not\b|unavailable|prohibited|ineligible|excluded|isn['’]t)|\bw[ -]?2[- ]only\b"
)
DIRECT = r"\b(?:no (?:recruitment |staffing |third.party )?agenc(?:y|ies)|no third.part(?:y|ies)|direct (?:candidates|applicants) only|no (?:recruiters|vendors)|do not (?:work|engage) with (?:agencies|recruiters|staffing|third.party)|no staffing firms)\b"


def eligibility(text, explicit=""):
    compact = " ".join(text.split())
    if re.search(REJECT, compact, re.I) or re.search(REJECT, str(explicit), re.I):
        return False, False
    direct = bool(re.search(DIRECT, compact, re.I))
    if re.fullmatch(C2C, str(explicit).strip(), re.I):
        return True, direct
    compact = re.sub(
        r"(?:comply[ -]to[ -]connect|chip[ -]to[ -]chip|consumer[ -]to[ -]consumer|customer[ -]to[ -]customer|nvlink)[ (/-]*c2c\b",
        "",
        compact,
        flags=re.I,
    )
    for m in re.finditer(C2C, compact, re.I):
        pre = compact[max(0, m.start() - 65) : m.start()]
        post = compact[m.end() : m.end() + 55]
        if re.search(
            r"(?:W[ -]?2|1099|employment type|contract(?: type)?|engagement|rate|pay type|open to|accepts?|allow(?:s|ed)?|available on|basis|vendors?)\b",
            pre,
            re.I,
        ) or re.match(
            r"[\s:/(,-]*(?:W[ -]?2|1099|yes|ok\b|allowed|available|contracts?|welcome|accepted|considered|eligible|rate|basis|permitted|\$\d+)",
            post,
            re.I,
        ):
            return True, direct
    return False, direct


def lever_jobs(payload):
    if not isinstance(payload, list):
        raise ValueError("Malformed Lever board")
    for p in payload:
        if p.get("country") != "US":
            continue
        cats = p.get("categories", {})
        text = " ".join(
            [
                p.get("descriptionPlain") or "",
                *(section.get("content", "") for section in p.get("lists", [])),
                p.get("additionalPlain") or "",
            ]
        )
        yield dict(
            title=p.get("text", ""),
            description=text,
            url=p.get("hostedUrl"),
            contract=cats.get("commitment", ""),
            location=cats.get("location", ""),
            posted=p.get("createdAt"),
        )


def public_job(raw, source, normalizer):
    desc = BeautifulSoup(
        html.unescape(raw.get("description") or raw.get("content") or ""), "html.parser"
    ).get_text(" ", strip=True)
    title = raw.get("title", "").strip()
    if not re.search(
        r"engineer|developer|architect|data |software|cloud|devops|infrastructure|systems?|analyst|programmer|cyber|technology|\bIT\b|consultant|salesforce|sap\b|QA\b|network|database|security",
        title,
        re.I,
    ):
        return
    eligible, direct = eligibility(title + " " + desc, raw.get("contract", ""))
    if not eligible:
        return
    row = normalizer(raw, source)
    if not row or row["contract"] != "C2C":
        return
    if source["kind"] == "greenhouse":
        if not re.search(
            r"\b(?:US|U\.S\.|USA|United States)\b", row["location"] + " " + desc
        ):
            return
        if re.search(r"fully remote.{0,50}anywhere in the US", desc, re.I):
            row["location"] = "Remote, US"
    if row.get("email") and not re.search(
        r"(?:contact (?:our )?recruiter|send (?:your )?(?:resume|CV)|submit (?:your )?(?:resume|CV))[^.]{0,65}"
        + re.escape(row["email"]),
        desc,
        re.I,
    ):
        row["email"] = ""
    row.update(title=title, directOnly=direct, sourceManaged=True)
    if direct:
        row.update(
            email="",
            notes="Direct applicants only. The posting excludes agency submissions.",
        )
    return row
