"""Only an operator can configure upstream domains or credentials."""

import re, json, html
from urllib.parse import urlsplit
from datetime import datetime
import httpx
from bs4 import BeautifulSoup
from .store import *
from . import discovery

SKILLS = "Blue Yonder|Merchandise Financial Planning|Python|Java|SQL|React|TypeScript|JavaScript|AWS|GCP|Azure|Snowflake|Spark|Scala|Kubernetes|Docker|C#|.NET|Node.js|Spring Boot|Microservices|Agile|Jira|Linux|Terraform|Selenium|SAP|Salesforce|Databricks|Power BI|Tableau|Go|Angular|Redux|HTML|CSS|Kafka|Oracle|ETL|DevOps|Django|PostgreSQL|Jenkins|REST|CI/CD|ServiceNow|SAS|Hadoop|MongoDB".split(
    "|"
)


def feeds():
    configs = json.loads(env("SOURCE_FEEDS", "[]"))
    for f in configs:
        if f.get("kind") == "greenhouse":
            if not re.fullmatch(r"[a-zA-Z0-9_-]+", f["board"]):
                raise ValueError()
            f["url"] = (
                "https://boards-api.greenhouse.io/v1/boards/"
                + f["board"]
                + "/jobs?content=true"
            )
        if f.get("kind") == "usaspending":
            f["url"] = discovery.SPENDING
        if f.get("kind") == "lever":
            if not re.fullmatch(r"[a-zA-Z0-9_-]+", f["board"]):
                raise ValueError("Invalid Lever board")
            f["url"] = (
                "https://api.lever.co/v0/postings/"
                + f["board"]
                + "?mode=json&limit=100&commitment=Contract"
            )
        if not f["url"].startswith("https://"):
            raise ValueError("HTTPS required")
        f["minutes"] = max(30, int(f.get("minutes", 30)))
    return configs


def public_feeds(db):
    return [
        {
            "name": f["name"],
            "type": f["kind"],
            "minutes": f["minutes"],
            "host": urlsplit(f["url"]).hostname,
            **{
                k: v
                for k, v in (get(db, "sync-" + f["name"], "sync", False) or {}).items()
                if k in ("last", "result", "count")
            },
        }
        for f in feeds()
    ]


def first(pattern, s):
    m = re.search(pattern, s, re.I)
    return m[1] if m else ""


def timestamp(s):
    if isinstance(s, (int, float)):
        return int(s if s > 100000000000 else s * 1000)
    try:
        return int(datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp() * 1000)
    except Exception:
        return 0


def normalize(x, source):
    desc = BeautifulSoup(
        html.unescape(str(x.get("description") or x.get("content") or "")),
        "html.parser",
    ).get_text(" ", strip=True)
    title = x.get("title", "")
    text = title + " " + desc
    contract = str(x.get("contract") or x.get("employmentType") or "")
    if re.search(
        r"\b(no|not|without)\s+(?:any\s+)?(?:c2c|corp.to.corp)|w[ -]?2 only|c2c (?:is )?not",
        text,
        re.I,
    ):
        contract = "W2"
    elif re.search(r"\b(c2c|corp[ -]to[ -]corp)\b", contract + " " + text, re.I):
        contract = "C2C"
    elif re.search(r"contract|temporary", contract + " " + text, re.I):
        contract = "Contract"
    elif "W2" not in contract:
        return
    loc = x.get("location") or x.get("jobLocation") or ""
    if isinstance(loc, list):
        loc = loc[0] if loc else ""
    if isinstance(loc, dict):
        addr = loc.get("address") or {}
        loc = loc.get("name") or ", ".join(
            filter(None, [addr.get("addressLocality"), addr.get("addressRegion")])
        )
    skills = x.get("skills") or [
        s
        for s in SKILLS
        if re.search(r"(?<!\w)" + re.escape(s) + r"(?!\w)", text, re.I)
    ]
    posted = timestamp(
        x.get("posted") or x.get("datePosted") or x.get("first_published")
    )
    return dict(
        kind="job",
        title=title,
        company=x.get("company") or source.get("company") or source["name"],
        location=loc,
        skills=", ".join(skills) if isinstance(skills, list) else skills,
        years=number_value(x.get("years") or first(r"(\d+)\+?\s*(?:years|yrs)", desc)),
        duration=x.get("duration")
        or first(r"(\d+\+?[\s-]+(?:months?|mos?|weeks?))", desc),
        authorization=x.get("authorization")
        or first(r"(?:work authorization|visa status)\s*[:\-]\s*([^\n.;]{1,70})", desc),
        rate=number_value(
            x.get("rate") or first(r"\$(\d{2,3})\s*(?:/|per\s*)(?:hr|hour)", desc)
        ),
        email=x.get("email") or first(r"([\w.+-]+@[\w.-]+\.[a-z]{2,})", desc),
        url=x.get("url") or x.get("absolute_url") or "",
        posted=posted,
        contract=contract,
        status=x.get("status", "Open"),
        source=source["name"],
    )


def number_value(n):
    try:
        return float(n)
    except Exception:
        return None


def parse(f, raw):
    if f["kind"] == "usaspending":
        yield from discovery.federal_leads(json.loads(raw))
    elif f.get("us_c2c") and f["kind"] in ("lever", "greenhouse"):
        obj = json.loads(raw)
        items = discovery.lever_jobs(obj) if f["kind"] == "lever" else obj["jobs"]
        for x in items:
            r = discovery.public_job(x, f, normalize)
            if r:
                yield r
    elif f["kind"] == "website":
        page = BeautifulSoup(raw, "html.parser")
        people = []
        for node in page.select('script[type="application/ld+json"]'):
            try:
                doc = json.loads(node.string or "")
            except Exception:
                continue
            for obj in doc if isinstance(doc, list) else doc.get("@graph", [doc]):
                if obj.get("@type") == "JobPosting":
                    obj.setdefault("url", f["url"])
                    yield normalize(obj, f)
                if obj.get("@type") in (
                    "Person",
                    "Organization",
                    "ContactPoint",
                ) and obj.get("email"):
                    same = obj.get("sameAs", [])
                    people.append(
                        dict(
                            contact=obj.get("name", ""),
                            email=obj["email"].removeprefix("mailto:"),
                            phone=obj.get("telephone", ""),
                            linkedin=next(
                                (
                                    x
                                    for x in (
                                        same if isinstance(same, list) else [same]
                                    )
                                    if "linkedin.com/" in x
                                ),
                                "",
                            ),
                        )
                    )
        for a in page.select('a[href^="mailto:"]'):
            people.append(dict(email=a["href"][7:].split("?")[0]))
        for p in people:
            yield dict(kind="vendor", company=f["company"], url=f["url"], **p)
    else:
        obj = json.loads(raw)
        if isinstance(obj, list):
            obj = {"vendors" if f["kind"] == "vendors" else "jobs": obj}
        for x in obj.get("vendors", []):
            yield {
                "kind": "vendor",
                **{
                    k: x[k]
                    for k in (
                        "company",
                        "contact",
                        "email",
                        "linkedin",
                        "phone",
                        "url",
                        "type",
                    )
                    if x.get(k)
                },
            }
        for x in obj.get("jobs", []):
            yield normalize(x, f)


def ingest(db, f, items):
    vendors = rows(db, "vendor")
    jobs = rows(db, "job")
    count = 0
    for item in items:
        if not item or not item.get("company"):
            continue
        if not all(isinstance(v, (int, float, str, type(None))) for v in item.values()):
            continue
        if any(
            item.get(k) and not str(item[k]).startswith("https://")
            for k in ("url", "linkedin")
        ):
            continue
        if item.get("email"):
            try:
                item["email"] = clean_email(item["email"])
            except HTTPException:
                item["email"] = ""
        email = item.get("email")
        contact = next(
            (
                v
                for v in vendors
                if (email and email == v.get("email"))
                or (not email and v["company"].casefold() == item["company"].casefold())
            ),
            None,
        )
        if not contact and not item.get("directOnly"):
            fields = (
                item.copy()
                if item["kind"] == "vendor"
                else {
                    "company": item["company"],
                    "email": email,
                    "url": item.get("url"),
                }
            )
            contact = put(
                db,
                {
                    **fields,
                    "kind": "vendor",
                    "source": f["name"],
                    "type": fields.get("type", f.get("vendor_type", "Staffing agency")),
                    "verification": "Unchecked",
                    "status": "New Lead",
                },
            )
            vendors.append(contact)
            log(db, contact["id"], "Discovered via " + f["name"])
            count += 1
        if item["kind"] == "job" and item.get("title") and item.get("url"):
            old = next((j for j in jobs if j.get("url") == item["url"]), None)
            if old and old.get("status") == "Closed" and not old.get("sourceClosed"):
                continue
            latest = {
                **(old or {}),
                **item,
                "vendor": contact["id"]
                if contact and not item.get("directOnly")
                else "",
            }
            if item.get("sourceManaged"):
                latest["sourceClosed"] = False
                if old and not old.get("sourceManaged"):
                    continue
                if old:
                    for k in (
                        "rate",
                        "years",
                        "email",
                        "duration",
                        "skills",
                        "authorization",
                        "location",
                    ):
                        if not latest.get(k) and old.get(k):
                            latest[k] = old[k]
            if old and latest == old:
                continue
            job = put(db, latest)
            if not old:
                count += 1
                jobs.append(job)
    if f.get("us_c2c") and f["kind"] == "greenhouse":
        # Only a successful complete board response can retire an old listing.
        live = {item.get("url") for item in items if item and item.get("kind") == "job"}
        for job in jobs:
            if (
                job.get("sourceManaged")
                and job.get("source") == f["name"]
                and job.get("status") == "Open"
                and job["url"] not in live
            ):
                put(db, {**job, "status": "Closed", "sourceClosed": True})
    return count


def due(f, last, clock, scheduled):
    if scheduled and f["minutes"] == 30:
        return last // 1800000 < clock // 1800000
    return clock - last >= f["minutes"] * 60000


def sync(force=False, scheduled=False):
    for f in feeds():
        key = "sync-" + f["name"]
        with Session() as db:
            prev = get(db, key, "sync", False) or {}
            if not force and not due(f, prev.get("last", 0), now(), scheduled):
                continue
        status = dict(id=key, kind="sync", last=now(), result="Failed", count=0)
        try:
            headers = (
                {"Authorization": "Bearer " + os.environ[f["token_env"]]}
                if f.get("token_env")
                else {}
            )
            query = (
                {"method": "POST", "json": discovery.award_query()}
                if f["kind"] == "usaspending"
                else {"method": "GET"}
            )
            with httpx.stream(
                url=f["url"], headers=headers, timeout=25, **query
            ) as res:
                res.raise_for_status()
                data = bytearray()
                for chunk in res.iter_bytes():
                    data.extend(chunk)
                    if len(data) > 16_000_000:
                        raise ValueError("Feed size")
            items = list(parse(f, bytes(data)))
            with writing() as db:
                count = ingest(db, f, items)
                put(db, {**status, "result": "Success", "count": count})
        except Exception:
            with writing() as db:
                put(db, status)


def verify(email):
    try:
        if env("HUNTER_KEY"):
            response = httpx.get(
                "https://api.hunter.io/v2/email-verifier",
                params={"email": email, "api_key": env("HUNTER_KEY")},
                timeout=20,
            )
            status = response.raise_for_status().json()["data"]["status"]
            return {
                "valid": "Verified",
                "invalid": "Invalid",
                "accept_all": "Catch-all",
            }.get(status, "Unconfirmed")
        result = validate_email(email, check_deliverability=True, timeout=7)
        return "Domain only" if getattr(result, "mx", None) else "Unconfirmed"
    except EmailNotValidError:
        return "Invalid"
    except Exception:
        return "Unconfirmed"
