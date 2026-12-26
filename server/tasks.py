from celery import Celery
from celery.schedules import crontab
from .store import *
from . import mail, sources

app = Celery("vendorconnect", broker=os.environ["REDIS_URL"])
app.conf.update(
    task_ignore_result=True,
    broker_connection_retry_on_startup=True,
    beat_schedule={
        "discovery": {"task": "discovery", "schedule": crontab(minute="0,30")},
        "inbox": {"task": "inbox", "schedule": 300.0},
        "reminders": {"task": "reminders", "schedule": 60.0},
    },
)


@app.task(name="discovery")
def discovery():
    sources.sync(scheduled=True)


@app.task(name="inbox")
def inbox():
    mail.check_mail()


@app.task(name="reminders")
def reminders():
    with writing() as db:
        for v in rows(db, "vendor"):
            if (
                v.get("due")
                and v["due"] <= now()
                and not any(v.get(k) for k in ("optOut", "bounced", "stopped"))
                and v.get("status") != "Follow-up Due"
            ):
                put(db, {**v, "status": "Follow-up Due"})
                log(db, v["id"], "Follow-up due")
        for s in rows(db, "oauth"):
            if now() - s["created"] > 600000:
                db.delete(db.get(Record, s["id"]))
