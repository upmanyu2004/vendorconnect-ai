"""Hermetic API tests. No provider requests, no writes to the running database."""

import os, tempfile, secrets
from pathlib import Path
from uuid import uuid4
from unittest.mock import patch
import pytest
from cryptography.fernet import Fernet

temp = tempfile.TemporaryDirectory()
os.environ.update(
    DATABASE_URL="sqlite:///" + str(Path(temp.name) / "test.db"),
    DATA_KEY=Fernet.generate_key().decode(),
    JWT_SECRET=secrets.token_urlsafe(48),
    ADMIN_EMAIL="admin@example.org",
    ADMIN_PASSWORD=secrets.token_urlsafe(20),
    MATCH_ENGINE="skills",
    SOURCE_FEEDS="[]",
    GMAIL_CLIENT_ID="mock",
    GMAIL_CLIENT_SECRET="mock",
)
os.environ.pop("REDIS_URL", None)
from fastapi.testclient import TestClient
from server.main import app
from server import store, sources, mail
from server.store import Session, writing, rows, now


def row(kind, **props):
    return dict(id=str(uuid4()), kind=kind, **props)


def vendor():
    return row(
        "vendor",
        company="Orbit Systems",
        contact="Jordan",
        email="talent@example.org",
        type="Prime vendor",
        status="New Lead",
    )


@pytest.fixture
def client():
    store.Base.metadata.drop_all(store.engine)
    with TestClient(app, headers={"X-VC": "1"}) as c:
        assert c.get("/api/state").status_code == 401
        assert (
            c.post(
                "/api/login",
                json=dict(
                    email=os.environ["ADMIN_EMAIL"],
                    password=os.environ["ADMIN_PASSWORD"],
                ),
            ).status_code
            == 200
        )
        yield c
    store.engine.dispose()


def add(c, *data):
    res = c.post("/api/records", json=data)
    assert res.status_code == 200, res.text
    return res.json()


def test_matching_privacy_and_placement(client):
    v = vendor()
    j = row(
        "job",
        title="Engineer",
        location="Remote",
        years=6,
        rate=80,
        contract="C2C",
        status="Open",
        skills="Python, SQL, Spark",
        vendor=v["id"],
    )
    c = row(
        "candidate",
        name="Candidate One",
        years=7,
        rate=77,
        location="NY",
        skills="Python, SQL",
        availability="Available",
        authorization="Check separately",
    )
    v, j, c = add(client, v, j, c)
    state = client.get("/api/state").json()
    assert state["matches"][0]["missing"] == ["Spark"]
    with Session() as db:
        assert "Candidate One" not in db.get(store.Record, c["id"]).data
    add(client, {**c, "availability": "Placed", "placementJob": j["id"]})
    state = client.get("/api/state").json()
    assert not state["matches"]
    assert any(x.get("action") == "Placement" for x in state["records"])


def test_duplicate_atomic_and_conflict(client):
    v = vendor()
    res = client.post(
        "/api/records", json=[v, {**vendor(), "email": "TALENT@EXAMPLE.ORG"}]
    )
    assert res.status_code == 409
    assert not client.get("/api/state").json()["records"]
    saved = add(client, v)[0]
    add(client, {**saved, "notes": "Changed"})
    assert client.post("/api/records", json=[saved]).status_code == 409


def test_viewer_and_logout(client):
    data = dict(
        name="Viewer",
        role="Viewer",
        email="viewer@example.org",
        password=secrets.token_urlsafe(18),
    )
    assert client.post("/api/team", json=data).status_code == 200
    assert client.post("/api/login", json=data).status_code == 200
    assert client.post("/api/records", json=[vendor()]).status_code == 403
    assert client.get("/api/team").status_code == 403
    assert client.post("/api/logout", json={}).status_code == 200
    assert client.get("/api/state").status_code == 401


@pytest.mark.parametrize(
    "sender,body,result",
    [
        ("talent@example.org", "Looks good", "Replied"),
        ("talent@example.org", "Unsubscribe", "Opted out"),
        ("postmaster@example.org", "Failed delivery to talent@example.org", "Bounced"),
    ],
)
def test_mail_approval_and_stop(client, sender, body, result):
    v = add(client, vendor())[0]
    draft = lambda: row(
        "email",
        subject="Partnership",
        body="Review",
        vendor=v["id"],
        provider="Gmail",
        template="Follow-up",
        delay=2,
    )
    m = add(client, draft())[0]
    assert client.post("/api/send", json=m).status_code == 409
    with (
        patch.object(mail, "headers", return_value={}),
        patch.object(mail, "deliver", return_value="stub") as deliver,
    ):
        assert client.post("/api/send", json={**m, "approved": True}).status_code == 200
        assert client.post("/api/send", json={**m, "approved": True}).status_code == 409
        with writing() as db:
            assert rows(db, "vendor")[0]["due"] > now()
            mail.reconcile(
                db, "Gmail", [(sender, now() + 1000, "Re: Partnership", body)]
            )
            assert rows(db, "vendor")[0]["due"] is None
            assert rows(db, "email")[0]["status"] == result
        f = add(client, draft())[0]
        assert client.post("/api/send", json={**f, "approved": True}).status_code == 409
        assert deliver.call_count == 1


def test_sources(client):
    f = dict(name="Company feed", kind="greenhouse", company="Orbit")
    raw = b'{"jobs":[{"title":"Java Developer","absolute_url":"https://example.org/jobs/3","content":"6 years Java C2C $80/hr contact hr@example.org"},{"title":"No C2C","absolute_url":"https://example.org/jobs/4","content":"W2 only"}]}'
    with writing() as db:
        for i in range(2):
            sources.ingest(db, f, sources.parse(f, raw))
        jobs = rows(db, "job")
        assert len(jobs) == 2
        assert {j["contract"] for j in jobs} == {"W2", "C2C"}
        assert next(j for j in jobs if j["contract"] == "C2C")["rate"] == 80
        assert len(rows(db, "vendor")) == 1
        assert not rows(db, "vendor")[0].get("proof")


def test_origin(client):
    assert (
        client.post(
            "/api/records",
            json=[vendor()],
            headers={"origin": "https://other.example.org"},
        ).status_code
        == 403
    )


def test_google_admin_setup_and_callback(client, monkeypatch):
    from urllib.parse import parse_qs, urlparse

    monkeypatch.delenv("GMAIL_CLIENT_ID", raising=False)
    monkeypatch.delenv("GMAIL_CLIENT_SECRET", raising=False)
    data = dict(
        client_id="12345-fixture.apps.googleusercontent.com",
        client_secret=secrets.token_urlsafe(26),
        redirect_uris=["https://wrong.example.org"],
    )
    route = "/api/oauth/gmail/configure"
    assert client.post(route, json=data).status_code == 422
    data["redirect_uris"] = [store.origin + "/api/oauth/return"]
    assert client.post(route, json=data).status_code == 200
    state = client.get("/api/state")
    assert "Gmail" in state.json()["configured"]
    assert data["client_secret"] not in state.text
    with Session() as db:
        assert (
            data["client_secret"] not in db.get(store.Record, "google-web-client").data
        )
    auth = client.post("/api/oauth", json={"provider": "Gmail"}).json()
    assert auth.startswith("https://accounts.google.com/")
    args = parse_qs(urlparse(auth).query)
    assert args["redirect_uri"] == data["redirect_uris"] and args["access_type"] == [
        "offline"
    ]
    assert args["code_challenge_method"] == ["S256"]
    assert set(args["scope"][0].split()) == {
        "https://www.googleapis.com/auth/gmail.readonly",
        "https://www.googleapis.com/auth/gmail.send",
    }
    with patch.object(mail.httpx, "post") as post:
        post.return_value.raise_for_status.return_value.json.return_value = {
            "access_token": "access",
            "refresh_token": "offline",
            "scope": args["scope"][0],
            "expires_in": 3600,
        }
        response = client.get(
            "/api/oauth/return",
            params=dict(state=args["state"][0], code="mock"),
            follow_redirects=False,
        )
        assert response.status_code == 307
        assert post.call_args.kwargs["data"]["client_secret"] == data["client_secret"]
        assert (
            client.get(
                "/api/oauth/return",
                params=dict(state=args["state"][0], code="mock"),
                follow_redirects=False,
            ).status_code
            == 404
        )
    assert client.get("/api/state").json()["mail"] == ["Gmail"]
    assert client.post(route, json=data).status_code == 409
    assert (
        client.post(
            "/api/oauth", json={"provider": "Gmail", "disconnect": True}
        ).status_code
        == 200
    )
    assert not client.get("/api/state").json()["mail"]


def test_google_admin_permissions(client):
    user = dict(
        email="sales@example.org",
        name="Recruiter",
        role="Recruiter",
        password=secrets.token_urlsafe(25),
    )
    assert client.post("/api/team", json=user).status_code == 200
    assert client.post("/api/login", json=user).status_code == 200
    assert client.post("/api/oauth/gmail/configure", json={}).status_code == 403
    assert client.post("/api/oauth", json={"provider": "Gmail"}).status_code == 403


def test_source_filtering_and_refresh(client):
    import json
    from server.discovery import eligibility
    from server.matching import match

    assert eligibility("Open to C2C")[0]
    for s in [
        "No C2C",
        "We do not engage with third-party staffing agencies, C2C, or 1099",
        "Comply to Connect (C2C)",
        "Contract NVLink-C2C architecture",
        "C2C not allowed",
        "No corp to corp",
        "W2 only. C2C",
    ]:
        assert not eligibility(s)[0], s
    f = {
        "kind": "greenhouse",
        "company": "Tech",
        "name": "Board",
        "us_c2c": True,
        "minutes": 30,
    }
    assert sources.due(f, 1801500, 3600030, True)
    assert not sources.due(f, 3600020, 3600030, True)
    raw = {
        "jobs": [
            {
                "title": "Cloud Engineer",
                "location": {"name": "USA"},
                "absolute_url": "https://example.org/careers",
                "content": "AWS. Engagement: W2, 1099 or C2C. No agencies please!",
            }
        ]
    }
    with writing() as db:
        for i in range(2):
            items = list(sources.parse(f, json.dumps(raw)))
            sources.ingest(db, f, items)
        assert len(rows(db, "job")) == 1 and not rows(db, "vendor")
        j = rows(db, "job")[0]
        assert j["directOnly"] and j["contract"] == "C2C"
        assert not match([j, row("candidate", skills="AWS", availability="Available")])[
            0
        ]
        sources.ingest(db, f, [])
        assert rows(db, "job")[0]["status"] == "Closed"
        sources.ingest(db, f, items)
        assert rows(db, "job")[0]["status"] == "Open"


def test_federal_leads(client):
    from server.discovery import federal_leads

    award = {
        "Recipient Name": "Example Tech",
        "Start Date": "2020-01-01",
        "End Date": "2099-01-01",
        "Description": "IT STAFFING",
        "Award ID": "A",
        "generated_internal_id": "CONT_AWD_A",
    }
    got = list(
        federal_leads({"results": [{**award, "End Date": "2020-02-01"}, award, award]})
    )
    assert len(got) == 1 and not got[0].get("proof")
    assert got[0]["url"] == "https://www.usaspending.gov/award/CONT_AWD_A"
