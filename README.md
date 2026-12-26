# VendorConnect AI

**[Open the interactive demo](https://upmanyu2004.github.io/vendorconnect-ai/)** · [Run locally](#run-the-full-workspace) · [Configure integrations](#connect-live-services)

VendorConnect AI helps US IT staffing teams track vendor relationships, find corp-to-corp (C2C) contracts, rank available consultants and review outreach in one workspace.

## Try the demo

1. Open **AI Matches** and select a match to see the score, matching skills and gaps.
2. Select **Draft submission**, edit the message and choose **Approve demo send**. Inspect the simulated result in **Outreach**.
3. Try **Candidates → Import** with the [sample CSV](examples/demo-hotlist.csv) or explore the Excel exports in **Reports**.
4. Choose **Demo data → Reset demo data** to start over.

The public demo runs in your browser without a login. It uses fictional records, simulated activity and rules-based matching. Edits stay in the tab session. Email delivery, external AI requests and live feeds are disabled. Use sample information only.

## What's in the full workspace

| Component | Purpose |
| --- | --- |
| React, TypeScript, Tailwind CSS | CRM, job and candidate search, importing files, reviewing emails and exporting workbooks |
| FastAPI and PostgreSQL | Shared records, role-based access, encrypted CRM fields and mailbox connections |
| Sentence Transformers | Candidate ranking with MiniLM similarity, explicit skill overlap and recruiter-readable explanations |
| Celery and Redis | Scheduled discovery, mailbox checks and follow-up reminders |
| Gmail and Outlook | OAuth integrations for approved outreach and reply tracking |

## Run the full workspace

Install Docker with Compose v2, Git and Python 3.11 or later. Run the following commands in a terminal.

```sh
git clone https://github.com/upmanyu2004/vendorconnect-ai.git
cd vendorconnect-ai
python setup.py
docker compose up -d --build --wait
docker compose ps
```

Open [the local app](http://127.0.0.1:8321/) and choose **Demo data → Sign in to live workspace**. Use `ADMIN_EMAIL` and `ADMIN_PASSWORD` from the generated `.env` file. You can change the initial admin email before first launch. Change your password in **Settings** after signing in. The live workspace starts empty. Configure [source feeds](#source-feeds) and [mailboxes](#mailboxes) separately.

Keep `.env`, OAuth client files, database backups and recruiting data private. The setup script creates a new file only when none exists. Preserve the original `DATA_KEY` for any existing database.

The first build downloads PyTorch CPU, Sentence Transformers and all-MiniLM-L6-v2. Inference uses the baked-in model. PostgreSQL and Redis stay on the internal Compose network. The web server listens on loopback port 8321. Run `docker compose stop` to pause services and `docker compose start` to resume them. Back up both the PostgreSQL volume and the encryption key before changing deployments.

## Recruiter workflow

1. Add vendors manually or import authorized contacts using **Vendors → Import**. CSV and XLSX templates are downloadable in the dialog. Use one row per recruiter. Duplicate email addresses are skipped. Vendor totals count CRM contact records. A company with several recruiters may appear more than once.
2. Set a vendor’s type and source. A confirmed prime needs both the prime type and evidence reviewed by a person. Record a reference to the agreement in the evidence field. Unconfirmed leads remain separate. The relationship is self-attested by a workspace editor.
3. In **Jobs**, add a C2C requirement or configure discovery feeds. Select a vendor to associate a recruiter with the posting. Fill in missing skills or rates from the original posting. Use Closed to take a job out of matching.
4. In **Candidates → Import**, use a text PDF of one résumé or the first worksheet of a CSV/XLSX hotlist. Use a header row and comma-separated skills. The parser reads up to 20 PDF pages, 500 data rows or 8 MB, in the browser. Scanned images need OCR first. Review extraction before saving. Source files are not uploaded or archived. Only the saved structured fields enter the database. Verify candidate consent, availability, and work authorization separately.
5. **AI Matches** ranks available candidates for open C2C roles. Scores allocate 50 points to exact skill coverage, 20 to MiniLM similarity, 15 to experience, 8 to rate, and 7 to location. In demo or fallback mode all 70 skill points use exact coverage. Scores below 35 are hidden. The dashboard counts pairs at 80 or above. The model uses titles and skills. Work authorization is displayed for review and is excluded from scoring. These are suggestions for a recruiter to review.
6. Open a match and select **Draft submission**. Check the recipient, role, candidate, and text. Save a draft or explicitly approve that exact version for delivery. Use **Outreach** for partnership messages and follow-ups. A delivery accepted by the provider is shown as sent. If delivery is ambiguous, inspect Sent items before creating a replacement. There is no automatic retry of an uncertain send.
7. Use **Follow-ups** to review pending reminders. The scheduler checks reminders every minute. Follow-ups require approval. Detected replies, opt-outs and bounces clear scheduled reminders. The contact’s **Log outcome** control also supports manual actions, including Interested. A reply stops follow-ups. An opt-out or bounce blocks further delivery to the contact. Inbox detection relies on sender, timestamp, subject and message previews. Check ambiguous replies and delivery notices manually.
8. Record a placement by editing the candidate, choosing Placed and selecting a role. **Reports** shows today and rolling 7- and 30-day totals. Response rate divides responses recorded in the period by emails sent in that period. Export a single dataset or the entire Excel workbook. Reports use the browser’s local day boundaries.

## Connect live services

After editing `.env`, run `docker compose up -d --build` to apply changes. Only set keys for services your organization authorizes. No OAuth apps, paid accounts or data licenses are included.

### Gmail setup

1. Choose a dedicated staffing mailbox. In a Google Cloud project, [enable Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com), complete the [consent audience](https://console.cloud.google.com/auth/audience) setup and allow the outreach account as a test user if the project is external and in Testing.
2. In [Google Auth Platform](https://console.cloud.google.com/auth/clients), create an OAuth **Web application** client. Register the authorized redirect URI exactly as shown below. Download the original client JSON with its secret.

```text
http://127.0.0.1:8321/api/oauth/return
```

3. Open [the local Gmail setup](http://127.0.0.1:8321/?setup=gmail#Gmail) in a regular browser. Sign into VendorConnect as an administrator and select **Set up Gmail**. Choose the client JSON and click **Save client securely**. The browser reads the file locally and sends only the client ID, secret and allowed redirect URIs to your server. The encrypted client is accessible to the worker without a container restart. Never send the file, secret, tokens or mailbox password by chat.
4. Choose **Continue with Google**. On Google's site, sign into the staffing mailbox and authorize gmail.send, gmail.readonly, and offline access. The read scope allows mailbox-wide read access. The application uses message previews to check replies, bounces and opt-outs. Workspace recruiters can send reviewed outreach through the connected mailbox. No Gmail password or general API key is used.
5. Check Integrations for Connected. External apps left in Google's Testing status may have a [seven-day refresh token](https://developers.google.com/identity/protocols/oauth2). For sustained use, arrange the appropriate Google Workspace approval or production OAuth configuration. Disconnecting removes the mailbox tokens. The stored client can be replaced while disconnected. The optional environment configuration below takes precedence when both variables are supplied.

### Mailboxes

Set APP_URL to the exact browser origin. For each provider register a web application with an exact callback of `APP_URL/api/oauth/return`. The default callback is `http://127.0.0.1:8321/api/oauth/return`. For a deployed origin configure HTTPS and the reverse proxy. Use a dedicated staffing mailbox. All recruiters in the workspace share its access.

| Provider | Server variables | Delegated scopes |
| --- | --- | --- |
| Google | GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET | gmail.send, gmail.readonly |
| Microsoft | OUTLOOK_CLIENT_ID, OUTLOOK_CLIENT_SECRET | Mail.Read, Mail.Send, offline_access |

An administrator selects **Integrations → Connect** and completes consent. The app uses OAuth authorization code flow with PKCE and single-use state. Access and refresh tokens are encrypted at rest. Inbox checks run every five minutes. Disconnecting removes the stored mailbox credentials. Revoke the application at the provider to remove its grant.

For registration and permission details see [Google web server OAuth](https://developers.google.com/identity/protocols/oauth2/web-server), [Gmail scopes](https://developers.google.com/workspace/gmail/api/auth/scopes), [Microsoft authorization code flow](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow) and [Microsoft Graph mail](https://learn.microsoft.com/en-us/graph/api/user-sendmail?view=graph-rest-1.0).

### Source feeds

The installed scheduler checks public feeds at minute 00 and 30 of every hour, in UTC, while the computer and Docker services are running. A successful check with zero new records is normal. A feed's publication and indexing schedule can be slower. Missing credentials never cause a fallback to sample data. To enable the included sources, set `SOURCE_FEEDS` in `.env` to the minified contents of [public-feeds.json](public-feeds.json) inside single quotes. Apply the changes with `docker compose up -d`.

| Configured source | Scope and handling |
| --- | --- |
| [USAspending](https://api.usaspending.gov/docs/endpoints) | Up to 60 recent US-recipient contract award results across IT services and temporary staffing NAICS codes. Uses IT staffing, staff augmentation and software support terms, a rolling 180-day transaction window and contract period dates. Keeps unique recipient leads. A prime award is not evidence of a current staffing agreement. |
| [CapNexus](https://job-boards.greenhouse.io/capstoneintegratedsolutions) | Complete public Greenhouse board. Checks for US tech positions with explicit C2C language. Excludes direct-only roles from matching and submissions. Auto-closes missing source-managed jobs after a successful full snapshot. |
| [Jobgether](https://jobs.lever.co/jobgether) and [CompassX](https://jobs.lever.co/compassx) | Public [Lever postings API](https://github.com/lever/postings-api). Up to 100 contract postings per board, restricted to US-based technology roles with explicit C2C language. Review the original posting for availability. Only complete Greenhouse snapshots can automatically close removed jobs. |

No key is required for these configured public reads. Public website inquiries in the CRM are general contacts, not confirmed recruiter inboxes. For broader coverage, obtain licensed partner feeds with the right to store results and poll every 30 minutes. Each source needs a compatible feed URL, its authentication method, the token or key supplied through server configuration, and schema or mapping documentation. The initial setup includes no credentials for LinkedIn, Indeed or Dice.

SOURCE_FEEDS is a single-quoted JSON array in the environment file. Each feed needs a unique short name. Only operators can set URLs. Use approved HTTPS sources. The worker polls every 30 minutes and respects longer minimum intervals set in minutes. The Integrations page reports host, last check, new records and success or failure. Sync now checks eligible feeds and mailboxes.

```dotenv
SOURCE_FEEDS='[{"name":"Acme careers","kind":"greenhouse","board":"replace-with-board-token","company":"Acme","minutes":30},{"name":"Agency contacts","kind":"website","url":"https://staffing.example.org/contact","company":"Agency","minutes":1440},{"name":"Dice","kind":"partner","url":"https://feed.example.org/authorized-jobs","token_env":"DICE_FEED_TOKEN","minutes":60}]'
DICE_FEED_TOKEN=replace-with-your-token
```

Replace examples before enabling. Use **greenhouse** with the public [Job Board API](https://developers.greenhouse.io/job-board.html) for approved boards. The **website** adapter reads JobPosting JSON-LD and explicit business contact markup or mailto links on the configured page. It does not crawl other pages, run JavaScript or access logged-in sessions. Confirm that automated collection is permitted.

**LinkedIn, Dice and Indeed** require access to a permitted data feed. The partner adapter accepts normalized JSON via HTTPS GET, with optional bearer authorization. It is not a native client for arbitrary private partner schemas. Configure each authorized endpoint or supply an organization-managed adapter transforming provider fields, pagination and authentication into this contract. Use a company-provided export if direct access is unavailable. No credentialed scraping or access bypass is included.

```json
{
  "vendors": [{"company":"Acme","contact":"Jamie Reed","email":"jamie@example.org","type":"Implementation partner","phone":"555-0100","url":"https://example.org/team","linkedin":"https://www.linkedin.com/in/example"}],
  "jobs": [{"company":"Acme","title":"Data Engineer","contract":"C2C","location":"Remote, US","years":6,"skills":["SQL","Python","Spark"],"authorization":"Review with recruiter","rate":78,"duration":"6 months","email":"jamie@example.org","posted":"2026-12-01T16:00:00Z","url":"https://example.org/jobs/42","status":"Open"}]
}
```

Use one unique source URL per job. Send explicit Closed updates for removals. Omitted listings are retained for manual review. Repeated job URLs update existing rows. The parser excludes generic permanent roles, treats unknown C2C eligibility conservatively and leaves unknown fields empty. Configure US IT sources and verify location, rate, restrictions, and job freshness against the original posting.

### Verification and writing

**Check email** performs a syntax and DNS mail-routing check by default. Domain only does not prove a mailbox exists. HUNTER_KEY enables [Hunter mailbox verification](https://hunter.io/api-documentation/v2). Using this option sends the business address to Hunter and may consume credits. Neither check certifies a prime contract.

LLM_URL accepts an OpenAI-compatible chat completions endpoint returning JSON with subject and body. Set LLM_MODEL and, when needed, LLM_KEY. A recruiter chooses generation explicitly. The request may include the first name of the contact, company, role, skills, experience and sender. Approve the external provider for this data first. The editable templates work without an LLM.

## Operations and limitations

- This build targets a single recruiting team. Admins manage connections and accounts. Recruiters can edit records and send. Viewers can read and export workspace data. Grant these roles only to authorized team members. A new sign-in invalidates the prior session for the same account.
- Account passwords are hashed with Argon2. JWT sessions use HttpOnly cookies, with Secure enabled for HTTPS. Login throttling uses Redis. CRM payloads and OAuth data are Fernet-encrypted. Account names, login emails and role metadata remain visible to database administrators. Protect host access and backups. See [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) and [session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).
- Before production use, review tenant access, retention and deletion procedures, consent, sender identity and opt-out obligations, provider approvals, secret management, restore testing and HTTPS configuration. The included deployment is local. No public production hosting, external provider credentials, or compliance certification is supplied.
- The workspace loads complete records and computes ranked pairs on refresh. Large deployments need server-side pagination and matching indexes. Worker and API health can be inspected with `docker compose ps` and `docker compose logs --tail=50 api worker beat`. The API health endpoint is `/api/health`.
- For isolated tests install server/requirements.txt and pytest in a virtual environment, then run `python -m pytest -q tests`. The tests use a temporary database and mock sending. For the static demo use `npm ci` and `npm run dev` inside web. Set VITE_SERVER=true before a server-backed UI build. Compose does this automatically.

## Build the demo

Use Node.js 24 and run `npm ci` in `web/`. Use `npm run dev` for local development. Run `npm run build:pages` to type-check the app and generate the static demo in `web/dist/` with the GitHub Pages path `/vendorconnect-ai/`. This build disables server mode. For a different repository name, adjust the base path in `web/package.json`.

The public site serves the root of the `gh-pages` branch. To update it, publish only the generated files from `web/dist/` and an empty `.nojekyll` file to that branch. Keep source code on `main`.
