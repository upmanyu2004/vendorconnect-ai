import os, json, secrets, time, re
from uuid import uuid4
from contextlib import contextmanager
from argon2 import PasswordHasher
from cryptography.fernet import Fernet
from email_validator import validate_email, EmailNotValidError
from fastapi import HTTPException
from sqlalchemy import create_engine, String, Text, select, text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

env = os.environ.get
engine = create_engine(os.environ["DATABASE_URL"], pool_pre_ping=True)
Session = sessionmaker(engine, expire_on_commit=False)
cipher = Fernet(os.environ["DATA_KEY"])
secret = os.environ["JWT_SECRET"]
origin = env("APP_URL", "http://127.0.0.1:8321").rstrip("/")
if len(secret) < 40:
    raise RuntimeError("Set a random JWT_SECRET of at least 40 characters")
hasher = PasswordHasher()


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "accounts"
    email: Mapped[str] = mapped_column(String(254), primary_key=True)
    name: Mapped[str]
    password: Mapped[str]
    role: Mapped[str]
    session: Mapped[str] = mapped_column(default="")


class Record(Base):
    __tablename__ = "records"
    id: Mapped[str] = mapped_column(String(100), primary_key=True)
    kind: Mapped[str] = mapped_column(String(30), index=True)
    data: Mapped[str] = mapped_column(Text)
    version: Mapped[int] = mapped_column(default=0)

    def read(self):
        return {
            **json.loads(cipher.decrypt(self.data.encode())),
            "id": self.id,
            "kind": self.kind,
            "version": self.version,
        }

    def write(self, values):
        self.version = (self.version or 0) + 1
        self.data = cipher.encrypt(json.dumps(values).encode()).decode()
        return self.read()


def now():
    return int(time.time() * 1000)


def uid():
    return str(uuid4())


def clean_email(email):
    try:
        return validate_email(
            email.strip(), check_deliverability=False, allow_smtputf8=False
        ).normalized.lower()
    except (EmailNotValidError, AttributeError):
        raise HTTPException(422, "Enter a valid business email.")


def init():
    Base.metadata.create_all(engine)
    with Session.begin() as db:
        if not db.scalar(select(User)):
            password = os.environ["ADMIN_PASSWORD"]
            if len(password) < 14:
                raise RuntimeError(
                    "Initial password must contain at least 14 characters"
                )
            db.add(
                User(
                    email=clean_email(os.environ["ADMIN_EMAIL"]),
                    name=env("ADMIN_NAME", "Administrator"),
                    password=hasher.hash(password),
                    role="Admin",
                )
            )


@contextmanager
def writing():
    with Session.begin() as db:
        if engine.dialect.name == "postgresql":
            db.execute(text("SELECT pg_advisory_xact_lock(584390120)"))
        yield db


def rows(db, *kinds):
    return [r.read() for r in db.scalars(select(Record).where(Record.kind.in_(kinds)))]


def get(db, key, kind, required=True):
    r = db.get(Record, key) if key else None
    if r and r.kind == kind:
        return r.read()
    if required:
        raise HTTPException(404, "Record not found.")


def put(db, r):
    r = dict(r)
    key = r.get("id") or uid()
    rec = db.get(Record, key)
    if rec is None:
        rec = Record(id=key, kind=r["kind"])
        db.add(rec)
    elif rec.kind != r["kind"]:
        raise HTTPException(409, "Conflicting record.")
    r.setdefault("created", now())
    result = rec.write(r)
    db.flush()
    return result


def log(db, vendor, action, actor="System", **data):
    put(db, dict(kind="event", vendor=vendor, action=action, actor=actor, **data))


STATUSES = [
    "New Lead",
    "Contacted",
    "Replied",
    "Interested",
    "Follow-up Due",
    "Onboarded",
    "Active Partner",
]
FIELDS = {
    "vendor": "company contact email phone linkedin url type status proof due notes source",
    "candidate": "name email title skills location years authorization rate availability availableDate notes phone",
    "job": "title company vendor skills years location authorization rate duration email url contract posted status source notes",
    "email": "vendor subject body template job candidate provider delay",
}
REQUIRED = {
    "vendor": "company",
    "job": "title",
    "candidate": "name",
    "email": "subject body vendor",
}


def save(db, data, who):
    kind = data.get("kind")
    if kind not in FIELDS:
        raise HTTPException(422, "Unknown record type.")
    key = data.get("id", "")
    if not isinstance(key, str) or not re.fullmatch(r"[\da-f-]{36}", key):
        raise HTTPException(422, "Invalid record ID.")
    old = get(db, key, kind, False) or {}
    if old.get("version") != data.get("version"):
        raise HTTPException(409, "The record changed. Refresh before editing.")
    r = {**old, "kind": kind, "id": key}
    for field in FIELDS[kind].split():
        x = data.get(field)
        if x is None:
            if field in data:
                r[field] = None
            continue
        if isinstance(x, str):
            if len(x) > (12000 if field in ["body", "notes"] else 1500):
                raise HTTPException(422, "Field too long.")
            x = x.strip()
        elif type(x) not in [int, float]:
            raise HTTPException(422, "Invalid field value.")
        if field in ["rate", "years", "delay", "posted", "due"] and x != "":
            try:
                x = float(x)
            except ValueError:
                raise HTTPException(422, "Expected a number.")
            if not 0 <= x <= 4102444800000:
                raise HTTPException(422, "Number outside range.")
        elif not isinstance(x, str):
            raise HTTPException(422, "Text field required.")
        if field in ("url", "linkedin") and x and not x.startswith("https://"):
            raise HTTPException(422, "Links must use HTTPS.")
        r[field] = x
    if not all(r.get(k) for k in REQUIRED[kind].split()):
        raise HTTPException(422, "Fill in required fields.")
    if r.get("email"):
        r["email"] = clean_email(r["email"])
    if kind in ("candidate", "vendor"):
        if r.get("email") and any(
            x["id"] != key and x.get("email") == r["email"] for x in rows(db, kind)
        ):
            raise HTTPException(409, "This contact already exists.")
    if kind == "vendor":
        if r.get("status") not in STATUSES:
            raise HTTPException(422, "Unknown vendor status.")
        if r.get("email") != old.get("email"):
            r["verification"] = "Unchecked"
            if old.get("optOut") or old.get("bounced"):
                raise HTTPException(
                    409, "Suppressed contact. Create a separate contact instead."
                )
        if r.get("proof") and r.get("type") != "Prime vendor":
            r["proof"] = ""
        if r.get("due") and (r.get("stopped") or r.get("optOut") or r.get("bounced")):
            r["due"] = None
        if (
            r.get("status") in ["Replied", "Interested"]
            and old.get("status") != r["status"]
        ):
            r.update(due=None, stopped=True)
        log(
            db,
            key,
            "Vendor " + ("updated" if old else "added") + " · " + r["status"],
            who,
            changes=[k for k in FIELDS[kind].split() if old.get(k) != r.get(k)],
        )
    elif kind == "candidate":
        if r.get("availability") not in ("Available", "On hold", "Placed"):
            raise HTTPException(422, "Invalid availability.")
        if r["availability"] == "Placed" and old.get("availability") != "Placed":
            job = get(db, data.get("placementJob"), "job", False)
            log(
                db,
                job.get("vendor") if job else None,
                "Placement",
                who,
                candidate=key,
                job=job["id"] if job else None,
            )
    elif kind == "job":
        if r.get("vendor"):
            get(db, r["vendor"], "vendor")
        if not r.get("posted"):
            r["posted"] = now()
    elif kind == "email":
        if r.get("template") not in (
            "Candidate submission",
            "Follow-up",
            "Partnership",
        ):
            raise HTTPException(422, "Choose an email type.")
        if old and old["status"] != "Draft":
            raise HTTPException(409, "Only drafts may be edited.")
        if re.search(r"[\r\n]", r["subject"]):
            raise HTTPException(422, "Use one line for the subject.")
        v = get(db, r["vendor"], "vendor")
        if not v.get("email"):
            raise HTTPException(422, "Enter the recruiter’s email first.")
        if r.get("template") == "Candidate submission":
            if (
                get(db, r.get("candidate"), "candidate").get("availability")
                != "Available"
                or get(db, r.get("job"), "job").get("status") != "Open"
                or get(db, r.get("job"), "job").get("directOnly")
            ):
                raise HTTPException(409, "Check candidate and job availability.")
        if data.get("to") and data.get("to") != v["email"]:
            raise HTTPException(409, "Recipient changed. Reopen the draft.")
        r.update(status="Draft", to=v["email"])
    return put(db, r)


def outcome(db, v, action, who="System", message=None):
    if action not in ["Replied", "Interested", "Bounced", "Opted out", "Done"]:
        raise HTTPException(422, "Invalid outcome.")
    v["due"] = None
    if action != "Done":
        v["stopped"] = True
        if action == "Opted out":
            v["optOut"] = True
        elif action == "Bounced":
            v.update(bounced=True, verification="Invalid")
        else:
            v["status"] = action
    if v.get("status") == "Follow-up Due":
        v["status"] = "Contacted"
    if message and action != "Done":
        message["status"] = action
        if action in ("Replied", "Interested", "Opted out"):
            message["responded"] = now()
        put(db, message)
    log(db, v["id"], action, who)
    return put(db, v)
