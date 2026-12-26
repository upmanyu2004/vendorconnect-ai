import base64, hashlib, httpx, re
from urllib.parse import urlencode
from email.message import EmailMessage
from email.utils import parseaddr
from .store import *
from .sources import timestamp

GOOGLE = "https://gmail.googleapis.com/gmail/v1/users/me/messages"
GRAPH = "https://graph.microsoft.com/v1.0/me"
MS = "https://login.microsoftonline.com/common/oauth2/v2.0/"
PROVIDERS = {
    "Gmail": (
        "https://accounts.google.com/o/oauth2/v2/auth",
        "https://oauth2.googleapis.com/token",
        "https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly",
    ),
    "Outlook": (MS + "authorize", MS + "token", "offline_access Mail.Read Mail.Send"),
}


def credentials(p):
    if p not in PROVIDERS:
        return None
    k = env(p.upper() + "_CLIENT_ID")
    v = env(p.upper() + "_CLIENT_SECRET")
    if k and v:
        return k, v
    if p == "Gmail":
        with Session() as db:
            saved = get(db, "google-web-client", "client", False)
            if saved:
                return saved["client_id"], saved["client_secret"]
    return None


def configure_google(data):
    if env("GMAIL_CLIENT_ID") and env("GMAIL_CLIENT_SECRET"):
        raise HTTPException(
            409, "The operator configured Gmail in the server environment."
        )
    if not (
        origin.startswith("https://")
        or re.fullmatch(r"http://(?:127\.0\.0\.1|localhost)(?::\d+)?", origin)
    ):
        raise HTTPException(409, "Use HTTPS or a loopback address.")
    key, secret = data.get("client_id"), data.get("client_secret")
    redirects = data.get("redirect_uris")
    if (
        not isinstance(key, str)
        or not re.fullmatch(r"[\w-]{4,200}\.apps\.googleusercontent\.com", key)
        or not isinstance(secret, str)
        or not re.fullmatch(r"[a-zA-Z0-9_-]{12,255}", secret)
    ):
        raise HTTPException(
            422,
            "Choose the original Google OAuth web client JSON with its full client secret.",
        )
    if not isinstance(redirects, list) or origin + "/api/oauth/return" not in redirects:
        raise HTTPException(
            422,
            "Register the exact callback shown here, then download the updated web client JSON.",
        )
    with writing() as db:
        if get(db, "Gmail", "mailbox", False):
            raise HTTPException(409, "Disconnect Gmail before changing the client.")
        put(
            db,
            dict(
                id="google-web-client",
                kind="client",
                client_id=key,
                client_secret=secret,
            ),
        )


def configured():
    return [p for p in PROVIDERS if credentials(p)]


def options(p):
    client = credentials(p)
    if not client:
        raise HTTPException(409, "Configure OAuth credentials first.")
    return dict(client_id=client[0], redirect_uri=origin + "/api/oauth/return")


def start(p, user):
    opts = options(p)
    state = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(48)
    challenge = (
        base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
        .decode()
        .rstrip("=")
    )
    with writing() as db:
        put(
            db,
            dict(
                kind="oauth",
                id=state,
                session=user.session,
                provider=p,
                verifier=verifier,
            ),
        )
    extra = (
        {"access_type": "offline", "prompt": "consent"}
        if p == "Gmail"
        else {"prompt": "select_account"}
    )
    return (
        PROVIDERS[p][0]
        + "?"
        + urlencode(
            {
                **opts,
                **extra,
                "response_type": "code",
                "scope": PROVIDERS[p][2],
                "state": state,
                "code_challenge": challenge,
                "code_challenge_method": "S256",
            }
        )
    )


def exchange(p, params):
    try:
        r = (
            httpx.post(
                PROVIDERS[p][1],
                data={
                    **options(p),
                    **params,
                    "client_secret": credentials(p)[1],
                },
                timeout=20,
            )
            .raise_for_status()
            .json()
        )
        if (
            p == "Gmail"
            and params.get("grant_type") == "authorization_code"
            and not set(PROVIDERS[p][2].split()).issubset(
                set(r.get("scope", "").split())
            )
        ):
            raise HTTPException(
                403,
                "Authorize both Gmail sending and read-only access, then reconnect.",
            )
        return {k: r[k] for k in ["access_token", "refresh_token"] if k in r} | {
            "expires": now() + int(r["expires_in"]) * 1000
        }
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            502, "Mailbox authorization failed. Reconnect in Integrations."
        )


def callback(state, code, user):
    with writing() as db:
        s = get(db, state, "oauth")
        if s["session"] != user.session or now() - s["created"] > 600000:
            raise HTTPException(403, "Expired authorization.")
        db.delete(db.get(Record, state))
    p = s["provider"]
    data = exchange(
        p, dict(code=code, code_verifier=s["verifier"], grant_type="authorization_code")
    )
    if not data.get("refresh_token"):
        raise HTTPException(409, "Grant offline access to connect your mailbox.")
    with writing() as db:
        put(db, dict(kind="mailbox", id=p, **data))


def headers(p):
    with writing() as db:
        rec = get(db, p, "mailbox")
        if rec["expires"] < now() + 90000:
            rec = put(
                db,
                {
                    **rec,
                    **exchange(
                        p,
                        dict(
                            refresh_token=rec["refresh_token"],
                            grant_type="refresh_token",
                        ),
                    ),
                },
            )
        return {"Authorization": "Bearer " + rec["access_token"]}


def deliver(p, m, h):
    if p == "Gmail":
        msg = EmailMessage()
        msg["To"] = m["to"]
        msg["Subject"] = m["subject"]
        msg.set_content(m["body"])
        raw = base64.urlsafe_b64encode(msg.as_bytes()).decode()
        return (
            httpx.post(GOOGLE + "/send", json={"raw": raw}, headers=h, timeout=20)
            .raise_for_status()
            .json()["id"]
        )
    payload = dict(
        subject=m["subject"],
        body=dict(contentType="Text", content=m["body"]),
        toRecipients=[dict(emailAddress=dict(address=m["to"]))],
    )
    httpx.post(
        GRAPH + "/sendMail",
        json={"message": payload, "saveToSentItems": True},
        headers=h,
        timeout=20,
    ).raise_for_status()
    return "accepted"


def send(key, version, who):
    with Session() as db:
        p = get(db, key, "email").get("provider")
    if p not in configured():
        raise HTTPException(409, "Connect a mailbox before sending.")
    h = headers(p)
    with writing() as db:
        m = get(db, key, "email")
        if m["status"] != "Draft" or m["version"] != version:
            raise HTTPException(409, "This draft changed or was already sent.")
        v = get(db, m["vendor"], "vendor")
        if (
            v.get("optOut")
            or v.get("bounced")
            or v.get("verification") == "Invalid"
            or (m["template"] == "Follow-up" and v.get("stopped"))
        ):
            raise HTTPException(409, "Contact suppressed or follow-ups stopped.")
        if m["template"] == "Candidate submission" and (
            get(db, m.get("candidate"), "candidate").get("availability") != "Available"
            or get(db, m.get("job"), "job").get("status") != "Open"
            or get(db, m.get("job"), "job").get("directOnly")
        ):
            raise HTTPException(409, "Check candidate and job availability.")
        if v.get("email") != m["to"]:
            raise HTTPException(409, "Recipient changed. Review the draft again.")
        put(db, {**m, "status": "Sending", "approvedBy": who, "approved": now()})
    try:
        receipt = deliver(p, m, h)
    except Exception:
        with writing() as db:
            put(db, {**get(db, key, "email"), "status": "Check mailbox"})
            log(db, v["id"], "Delivery unconfirmed", who)
        raise HTTPException(
            502,
            "Delivery unconfirmed. Check Sent items before composing another email.",
        )
    with writing() as db:
        v = get(db, m["vendor"], "vendor")
        put(
            db,
            {
                **get(db, key, "email"),
                "status": "Sent",
                "sent": now(),
                "receipt": receipt,
            },
        )
        if v["status"] in ["New Lead", "Follow-up Due"]:
            v["status"] = "Contacted"
        delay = m.get("delay")
        if not v.get("stopped"):
            v["due"] = now() + int(delay) * 86400000 if delay else None
        put(db, v)
        log(
            db,
            v["id"],
            m["template"] + " sent",
            who,
            email=key,
            candidate=m.get("candidate"),
            job=m.get("job"),
        )


def inbox(p, h, since):
    if p == "Gmail":
        params = {"q": "after:" + str(since // 1000), "maxResults": 100}
        for _ in range(10):
            res = (
                httpx.get(GOOGLE, params=params, headers=h, timeout=15)
                .raise_for_status()
                .json()
            )
            for ref in res.get("messages", []):
                r = (
                    httpx.get(
                        GOOGLE + "/" + ref["id"],
                        params={"format": "full"},
                        headers=h,
                        timeout=15,
                    )
                    .raise_for_status()
                    .json()
                )
                if "SENT" in r.get("labelIds", []):
                    continue
                fields = {
                    k["name"].lower(): k["value"] for k in r["payload"]["headers"]
                }
                yield (
                    parseaddr(fields.get("from", ""))[1],
                    int(r["internalDate"]),
                    fields.get("subject", ""),
                    r.get("snippet", ""),
                )
            if not res.get("nextPageToken"):
                return
            params["pageToken"] = res["nextPageToken"]
    else:
        from datetime import datetime, timezone

        dt = datetime.fromtimestamp(since / 1000, timezone.utc).strftime(
            "%Y-%m-%dT%H:%M:%SZ"
        )
        url = (
            GRAPH
            + "/mailFolders/inbox/messages?"
            + urlencode(
                {
                    "$filter": "receivedDateTime ge " + dt,
                    "$select": "from,subject,bodyPreview,receivedDateTime",
                    "$top": 100,
                }
            )
        )
        for _ in range(10):
            res = httpx.get(url, headers=h, timeout=20).raise_for_status().json()
            for r in res["value"]:
                yield (
                    r.get("from", {}).get("emailAddress", {}).get("address", ""),
                    timestamp(r["receivedDateTime"]),
                    r.get("subject") or "",
                    r.get("bodyPreview") or "",
                )
            url = res.get("@odata.nextLink", "")
            if not url.startswith("https://graph.microsoft.com/"):
                return
    raise RuntimeError("Mailbox backlog")


def reconcile(db, p, items):
    sent = sorted(
        [m for m in rows(db, "email") if m.get("sent") and m.get("provider") == p],
        key=lambda x: -x["sent"],
    )
    for sender, received, subject, preview in sorted(items, key=lambda x: x[1]):
        sender = sender.lower()
        bounce = sender.startswith(("mailer-daemon@", "postmaster@"))
        targets = [
            m
            for m in sent
            if m["sent"] < received
            and (sender == m["to"] or (bounce and m["to"] in preview.lower()))
        ]
        if not targets:
            continue
        m = next(
            (m for m in targets if m["subject"].lower() in subject.lower()), targets[0]
        )
        if received <= m.get("lastReceived", 0):
            continue
        v = get(db, m["vendor"], "vendor")
        if v.get("email") != m["to"]:
            continue
        reply = re.split(
            r"On .*wrote:|From:|-----Original Message|>",
            preview,
            maxsplit=1,
            flags=re.I,
        )[0]
        action = (
            "Bounced"
            if bounce
            else "Opted out"
            if re.search(
                r"\b(unsubscribe|opt out|remove me|do not contact|stop emailing)\b",
                reply,
                re.I,
            )
            else "Replied"
        )
        m.update(lastReceived=received, reply=reply[:500])
        outcome(db, v, action, p, m)


def check_mail():
    with Session() as db:
        connected = rows(db, "mailbox")
    for box in connected:
        p = box["id"]
        until = now()
        try:
            items = list(
                inbox(p, headers(p), box.get("last", until - 86400000) - 60000)
            )
            with writing() as db:
                reconcile(db, p, items)
                put(db, {**get(db, p, "mailbox"), "last": until, "error": False})
        except Exception:
            with writing() as db:
                current = get(db, p, "mailbox", False)
                if current:
                    put(db, {**current, "error": True})
