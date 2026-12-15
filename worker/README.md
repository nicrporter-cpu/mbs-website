# MBS forms backend

A Cloudflare Worker that receives the four website forms (Join, Event
registration, Contact, Newsletter — see `../screens/JoinScreen.jsx`,
`../screens/RegisterScreen.jsx`, `../screens/ContactScreen.jsx`,
`../screens/_patches.jsx`'s `Newsletter`), then:

- emails a notification to `munichbusinesssociety@gmail.com` (via Resend)
- appends a row to a Google Sheet
- for Join, stores the CV/enrollment-certificate uploads in R2
- sends the person who submitted a short auto-reply, in their site language

This is a separate, independently-deployed project. It has nothing to do
with `../build/build.py` or GitHub Pages — deploying the Worker and
publishing the static site are two unrelated steps.

## One-time setup

You'll need three external accounts. Do them in this order:

### 1. Cloudflare (free)

Sign up at [dash.cloudflare.com](https://dash.cloudflare.com) if you don't
already have an account. Then, from this directory:

```bash
npm ci
npx wrangler login
npx wrangler r2 bucket create mbs-form-uploads
```

### 2. Resend (free tier: 3,000 emails/month, 100/day — plenty for this)

1. Sign up at [resend.com](https://resend.com).
2. Add `munich-business-society.com` as a sending domain (or better, an
   isolated subdomain like `mail.munich-business-society.com`, so the DNS
   changes below can't affect the records GitHub Pages needs).
3. Resend will show you SPF/DKIM DNS records to add. Add them **at your
   domain registrar's own DNS panel** — this is separate from both the
   `CNAME` file in the repo root and from Cloudflare (this Worker
   deliberately doesn't move any DNS onto Cloudflare, see the plan).
4. Wait for the domain to show as verified in Resend, then create an API key.

### 3. Google Sheets

1. Create a Google Cloud project.
2. Enable the **Google Sheets API** for it.
3. Create a **Service Account**, then create and download its JSON key file.
4. Create a Google Sheet named "MBS Form Submissions" with three tabs, named
   exactly `Join`, `Contact`, `Newsletter`. Give each a header row matching
   the columns `index.js`'s `buildSheetRow()` writes (timestamp first, then
   the form's fields in order — check that function if unsure).
   Event registrations go to a second, separate Sheet ("Munich Business
   Society Event-Anmeldungen") with one tab named exactly `Events`. Its
   header row (17 columns):
   `Eingang | Status | Event-ID | Event | Event-Datum | Mitglied/Gast | Vorname | Nachname | E-Mail | Telefon | Hochschule | Niveau | Studiengang | Fachsemester | Sprache | Anmelde-ID | Mail`.
   Every new row starts with the status `offen`; the board sets it to
   `zugesagt` or `abgesagt` and sends the emails from the Sheet's menu (see
   "Confirmed and declined emails"). `Mail` shows which one was sent last and
   when. Only the script writes to it, so don't edit it by hand.
5. Share both Sheets with the service account's `client_email` address, with
   **Editor** access.
6. Copy each Sheet's ID from its URL (`.../spreadsheets/d/THIS_PART/edit`).

## Configuration

Edit `wrangler.toml`'s `[vars]` block: set `SPREADSHEET_ID` and
`EVENTS_SPREADSHEET_ID` from step 3.6 above. `NOTIFY_TO_EMAIL`, `ALLOWED_ORIGINS` and `FROM_EMAIL` already have
sensible production defaults — change `FROM_EMAIL` if you verified a
different sending domain/subdomain in Resend than the default.

Set secrets (never committed, never appear in `wrangler.toml`):

```bash
npx wrangler secret put RESEND_API_KEY
# paste the key from Resend step 2.4

npx wrangler secret put GOOGLE_SERVICE_ACCOUNT_B64
# paste the base64 of the ENTIRE downloaded service-account JSON file, one line:
#   macOS/Linux: base64 -i path/to/key.json | tr -d '\n'

npx wrangler secret put ADMIN_FILE_TOKEN
# a long random string used to gate /files/:key downloads, e.g.:
#   openssl rand -hex 32

npx wrangler secret put DECISION_SECRET
# another long random string (32+ characters), shared only with the Sheet's
# script (see below). Without it, /event-decision rejects every request.
```

## Confirmed and declined emails

The board sets a registration's status to `zugesagt` or `abgesagt`, then picks
**MBS Events > Zu- und Absagen senden …** in the Sheet. The script shows how
many emails would go out per event, and only sends after a "Yes". The Worker's
`POST /event-decision` sends each one through Resend, with a calendar file for
confirmed places.

One-time setup:

1. Deploy the Worker, and set its `DECISION_SECRET` (see above).
2. Publish the Resend templates `event-confirmed-de/-en` and
   `event-declined-de/-en` with the `EVENT_NOTE` variable.
3. In the event Sheet, open **Extensions > Apps Script**, replace the contents
   with `apps-script/Code.gs`, and save.
4. In the Apps Script **Project Settings**, add a script property named
   `DECISION_SECRET` with exactly the same value. Never put it in the code or
   in a cell. Anyone who can edit the Sheet can open the script and read it.
5. Reload the Sheet and run **MBS Events > Spalten einrichten** once. Google
   asks for permission the first time. This also replaces the unused
   `Geschlecht` column. Do this before the first real registration.

How it avoids wrong or double emails:

- A person who already got the current decision isn't emailed again. If the
  decision changes later, the new email goes out, and the question before
  sending points it out.
- If somebody is marked as decided in more than one row for the same event,
  none of those rows is sent until only one is left.
- Every send has an idempotency key, so repeating it within 24 hours after a
  dropped connection doesn't send it twice. If the event changed in between,
  Resend rejects the repeat. Check Resend's log before trying again.
- Nothing is sent for events that are over or not in the deployed list.
- Resend's daily limit counts every email. On the free plan (100 a day), each
  registration already uses two. When the limit is reached, the script stops.
  Run it again later for the rest.

## Local development

```bash
cp .dev.vars.example .dev.vars
# fill in test/sandbox values

npm run dev
# Worker runs at http://localhost:8787, R2 emulated locally
```

In a second terminal, run the site's existing dev server (`../serve.sh`, or
the `.claude/launch.json` config) so the frontend runs from a real HTTP
origin at `http://localhost:8765` — required for CORS to behave like
production. Opening the site by double-clicking the HTML files (`file://`)
cannot be used to test form submission, since `file://` has no CORS-
compatible origin. `screens/data.js`'s `window.MBS_API_ENDPOINT` already
points at `http://localhost:8787/submit` automatically whenever the site is
served from `localhost`.

## Tests

```bash
npm test
```

Runs the tests in `test/` with Node's built-in test runner (Node 22 or
later). Every network call is stubbed, so the tests never reach Google,
Resend or Cloudflare. `test/options.test.js` also fails if the dropdown
values in `../screens/data.js` change without `src/lib/options.js`.

## Deploy

```bash
npm ci
npm run deploy
```

`package-lock.json` pins the exact Wrangler version; `npm ci` installs exactly
that. The rate limiting bindings in `wrangler.toml` need Wrangler 4.36 or
later.

This publishes to `https://mbs-website.<your-account>.workers.dev`. Confirm
that exact URL matches the production branch of `window.MBS_API_ENDPOINT` in
`../screens/data.js` — if your Worker subdomain differs, update it there and
rerun `../build/build.py` and `../build/build_single.py`.

## Security model

- **CORS** (`ALLOWED_ORIGINS` in `wrangler.toml`) only stops a browser from
  letting some *other* website's page call this endpoint silently on a
  visitor's behalf. It does **not** stop a direct `curl`/script call with a
  forged `Origin` header — CORS is enforced by browsers, not by this server.
- `lib/ratelimit.js` limits `/submit` per visitor IP and per address an
  auto-reply goes to, using Cloudflare's rate limiting bindings (the
  `[[ratelimits]]` entries in `wrangler.toml`). A request over the limit gets
  HTTP 429 with `error: "rate_limited"`, and the forms tell the visitor to
  wait a minute. The address is hashed before it is used as a limiter key.
  Bodies over 21 MB are refused before they are read in full.
- The spam defense is `lib/spam.js`: a hidden honeypot field
  and a minimum time-since-the-form-rendered check, both verified
  server-side. A submission that trips either check gets a fake `{ok:true}`
  response and is otherwise ignored — a bot that sees the same "success" a
  real visitor gets has no signal to adapt on.
- `lib/validate.js` re-checks required fields, text lengths, dropdown values
  and file sizes server-side, since the frontend's own validation can always
  be bypassed by calling `/submit` directly. It works out each upload's type
  from its first bytes (`lib/filetype.js`) instead of trusting the type the
  browser sends, and the file is stored and downloaded under that type.
- Uploaded files (`GET /files/:key`) are never public — every link requires
  `?token=` to match the `ADMIN_FILE_TOKEN` secret. Files are always sent as
  downloads, with `nosniff` and `no-store`. If you want per-person
  access control instead of one shared token, Cloudflare Access is the
  natural upgrade — not implemented here.

## Known limits

- The required-field list and the length limits in `lib/validate.js` are
  hand-duplicated from the frontend (`screens/JoinScreen.jsx`,
  `screens/RegisterScreen.jsx`, `screens/ContactScreen.jsx`,
  `screens/_patches.jsx`, `maxLength` on each field) and will silently drift
  if one side changes without the other. Worth a periodic manual check. The
  dropdown values are checked by `npm test`.
- An event registration only succeeds if its Sheet row was written, because the
  notification email holds just the event, the name and a link to the Sheet.
  If the Sheet fails, the visitor sees the "email us directly" message and no
  emails are sent.
- Event registrations aren't counted, so `full` has to be set by hand. The
  Worker does reject unknown, full, closed and past events, and guests at
  members-only events. It uses `src/events.js`, which `../build/build.py`
  generates from `../events.json`, so redeploy after every event change.
  Membership itself is self-declared.
- The event auto-reply uses the Resend templates `event-received-de` and
  `event-received-en`. Both must be **published**. If one isn't, or
  `RESEND_API_KEY` can't use it, the registration is still saved but no
  auto-reply goes out; `npm run tail` shows the error. `resend-templates/`
  holds copies of all six templates, so update Resend and the copy together.
- File size cap is 10 MB per file (`lib/validate.js`'s `MAX_FILE_BYTES`);
  raise it there if needed.
