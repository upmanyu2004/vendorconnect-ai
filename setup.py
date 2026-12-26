"""Create local Docker Compose configuration without printing secrets."""

import os, base64, secrets, sys
from pathlib import Path

path = Path(sys.argv[1] if len(sys.argv) > 1 else ".env")
with path.open("x", encoding="utf-8") as out:
    os.chmod(path, 0o600)
    out.write(f"""APP_URL=http://127.0.0.1:8321
ADMIN_EMAIL=admin@vendorconnect.example.org
ADMIN_PASSWORD={secrets.token_urlsafe(22)}
DB_PASSWORD={secrets.token_hex(24)}
JWT_SECRET={secrets.token_hex(48)}
DATA_KEY={base64.urlsafe_b64encode(os.urandom(32)).decode()}
SOURCE_FEEDS='[]'
GMAIL_CLIENT_ID=
GMAIL_CLIENT_SECRET=
OUTLOOK_CLIENT_ID=
OUTLOOK_CLIENT_SECRET=
LLM_URL=
LLM_MODEL=
LLM_KEY=
HUNTER_KEY=
""")
print(
    "Created local configuration. Use ADMIN_EMAIL and ADMIN_PASSWORD for initial sign-in."
)
