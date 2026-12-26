import jwt
from pathlib import Path
from contextlib import asynccontextmanager
from fastapi import FastAPI, Depends, Request, Response
from fastapi.responses import RedirectResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from argon2.exceptions import VerificationError
from .store import *
from . import matching, mail, sources


@asynccontextmanager
async def lifespan(app):
    init()
    yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def headers(request: Request, call_next):
    if request.method not in ["GET", "HEAD"] and (
        request.headers.get("origin", origin) != origin
        or request.headers.get("x-vc") != "1"
    ):
        return JSONResponse(
            status_code=403, content={"detail": "Unexpected request origin."}
        )
    response = await call_next(request)
    response.headers.update(
        {
            "Referrer-Policy": "no-referrer",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "DENY",
            "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; worker-src 'self' blob:; script-src 'self' 'wasm-unsafe-eval'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
        }
    )
    return response


def current(request: Request):
    try:
        claims = jwt.decode(
            request.cookies.get("vc", ""),
            secret,
            algorithms=["HS256"],
            issuer="vendorconnect",
            options={"require": ["exp", "sub", "jti"]},
        )
        with Session() as db:
            u = db.get(User, claims["sub"])
            if u and u.session and secrets.compare_digest(u.session, claims["jti"]):
                return u
    except jwt.PyJWTError:
        pass
    raise HTTPException(401, "Sign in to the live workspace.")


def writer(u=Depends(current)):
    if u.role not in ("Admin", "Recruiter"):
        raise HTTPException(403, "Read-only account.")
    return u


def admin(u=Depends(current)):
    if u.role != "Admin":
        raise HTTPException(403, "Administrator access required.")
    return u


def profile(u):
    return dict(email=u.email, name=u.name, role=u.role)


@app.get("/api/health")
def health():
    return {"ok": True}


@app.post("/api/login")
def login(data: dict, request: Request, response: Response):
    if env("REDIS_URL"):
        from redis import Redis

        r = Redis.from_url(env("REDIS_URL"))
        key = "login:" + request.client.host + ":" + str(now() // 60000)
        if r.incr(key) > 16:
            raise HTTPException(429, "Try again in one minute.")
        r.expire(key, 90)
    with Session.begin() as db:
        u = db.get(User, clean_email(data.get("email", "")))
        try:
            if not u or not hasher.verify(u.password, str(data.get("password", ""))):
                raise VerificationError()
        except VerificationError:
            raise HTTPException(401, "Invalid email or password.")
        u.session = secrets.token_urlsafe(32)
        token = jwt.encode(
            dict(
                iss="vendorconnect",
                sub=u.email,
                jti=u.session,
                exp=int(time.time()) + 28800,
            ),
            secret,
            algorithm="HS256",
        )
        response.set_cookie(
            "vc",
            token,
            max_age=28800,
            httponly=True,
            samesite="lax",
            secure=origin.startswith("https://"),
        )
        return profile(u)


@app.post("/api/logout")
def logout(response: Response, u=Depends(current)):
    with Session.begin() as db:
        db.get(User, u.email).session = ""
    response.delete_cookie("vc")


@app.post("/api/password")
def change(data: dict, u=Depends(current)):
    try:
        hasher.verify(u.password, data.get("old", ""))
    except VerificationError:
        raise HTTPException(422, "Check your current password.")
    if len(data.get("password", "")) < 14:
        raise HTTPException(422, "Use at least 14 characters.")
    with Session.begin() as db:
        db.get(User, u.email).password = hasher.hash(data["password"])


@app.get("/api/team")
def team(u=Depends(admin)):
    with Session() as db:
        return [profile(x) for x in db.scalars(select(User))]


@app.post("/api/team")
def team_update(data: dict, u=Depends(admin)):
    email = clean_email(data["email"])
    if u.email == email:
        raise HTTPException(409, "Cannot change your own role.")
    with writing() as db:
        account = db.get(User, email)
        if data.get("remove"):
            if account:
                db.delete(account)
            return
        if data.get("role") not in ["Recruiter", "Admin", "Viewer"]:
            raise HTTPException(422, "Invalid role.")
        if account:
            account.role = data["role"]
            account.session = ""
        else:
            if len(data.get("password", "")) < 14:
                raise HTTPException(422, "Use at least 14 characters.")
            db.add(
                User(
                    email=email,
                    name=data["name"],
                    role=data["role"],
                    password=hasher.hash(data["password"]),
                )
            )


@app.get("/api/state")
def state(user=Depends(current)):
    with Session() as db:
        records = rows(db, "vendor", "job", "candidate", "event", "email")
        connected = rows(db, "mailbox")
        feeds = sources.public_feeds(db)
    scores, model = matching.match(records)
    return dict(
        user=profile(user),
        records=records,
        matches=scores,
        model=model,
        mail=[x["id"] for x in connected],
        mailboxErrors=[x["id"] for x in connected if x.get("error")],
        configured=mail.configured(),
        gmailSetup=not (env("GMAIL_CLIENT_ID") and env("GMAIL_CLIENT_SECRET")),
        callback=origin + "/api/oauth/return",
        feeds=feeds,
        llm=bool(env("LLM_URL") and env("LLM_MODEL")),
        verify=bool(env("HUNTER_KEY")),
    )


@app.post("/api/records")
def update(data: list[dict], u=Depends(writer)):
    if not 1 <= len(data) <= 500:
        raise HTTPException(422, "Choose 1–500 records.")
    with writing() as db:
        return [save(db, r, u.email) for r in data]


@app.post("/api/outcome")
def status(data: dict, u=Depends(writer)):
    with writing() as db:
        v = get(db, data["id"], "vendor")
        m = max(
            (m for m in rows(db, "email") if m.get("sent") and m["vendor"] == v["id"]),
            key=lambda m: m["sent"],
            default=None,
        )
        outcome(db, v, data["action"], u.email, m)


@app.post("/api/verify")
def verify(data: dict, u=Depends(writer)):
    with Session() as db:
        email = get(db, data["id"], "vendor").get("email")
    if not email:
        raise HTTPException(422, "Enter a business email first.")
    result = sources.verify(email)
    with writing() as db:
        vendor = get(db, data["id"], "vendor")
        if vendor["email"] != email:
            raise HTTPException(409, "Email changed.")
        put(db, {**vendor, "verification": result})
        log(db, vendor["id"], "Email check · " + result, u.email)
    return result


@app.post("/api/sync")
def sync(u=Depends(admin)):
    sources.sync()
    mail.check_mail()


@app.post("/api/generate")
def generate(data: dict, u=Depends(writer)):
    return matching.generate(
        {
            k: str(data.get(k, ""))[:400]
            for k in [
                "template",
                "company",
                "firstName",
                "title",
                "skills",
                "years",
                "sender",
            ]
        }
    )


@app.post("/api/send")
def send(data: dict, u=Depends(writer)):
    if data.get("approved") is not True:
        raise HTTPException(409, "Approval required.")
    mail.send(data["id"], data["version"], u.email)


@app.post("/api/oauth/gmail/configure")
def configure_google(data: dict, u=Depends(admin)):
    mail.configure_google(data)
    return {"configured": True}


@app.post("/api/oauth")
def oauth(data: dict, u=Depends(admin)):
    if data.get("disconnect"):
        with writing() as db:
            get(db, data["provider"], "mailbox")
            db.delete(db.get(Record, data["provider"]))
        return
    return mail.start(data["provider"], u)


@app.get("/api/oauth/return")
def oauth_return(state: str, code: str, u=Depends(admin)):
    mail.callback(state, code, u)
    return RedirectResponse(origin + "/#Integrations")


web = Path(__file__).resolve().parents[1] / "dist"
if web.is_dir():
    app.mount("/", StaticFiles(directory=web, html=True), name="web")
