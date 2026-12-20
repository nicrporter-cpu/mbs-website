# MBS forms backend

A Cloudflare Worker that receives the four website forms (Join, Event
registration, Contact, Newsletter — see `../screens/JoinScreen.jsx`,
`../screens/RegisterScreen.jsx`, `../screens/ContactScreen.jsx`,
`../screens/_patches.jsx`'s `Newsletter`), then:

- emails a notification to `munichbusinesssociety@gmail.com` (via Resend)
- appends a row to a Google Sheet
- for Join, stores the CV/enrollment-certificate uploads in R2
- sends the person who submitted a short auto-reply, in their site language

Once a day it can also delete old form data (see "Retention").

The newsletter works differently (double opt-in, see "Newsletter" below): the
signup only sends a confirmation link, and the address reaches the Sheet once
its owner confirms.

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
4. Create a Google Sheet named "MBS Form Submissions" with four tabs, named
   exactly `Join`, `Contact`, `Newsletter`, `Newsletter-Abmeldungen`. Give
   `Join` and `Contact` a header row matching the columns `index.js`'s
   `buildSheetRow()` writes (timestamp first, then the form's fields in order —
   check that function if unsure). The two newsletter tabs get these header
   rows (see "Newsletter" below):
   `Newsletter`: `E-Mail | Angemeldet | Bestätigt | Sprache | Einwilligungstext | Hash | Name`
   (Name is optional; the Worker reads A to F, so keep Hash in F)
   `Newsletter-Abmeldungen`: `Abgemeldet | Hash`
   The `Newsletter` tab used to get one row per signup, unconfirmed. Those
   rows have no proof of consent; ask the board what to do with them before
   sending anything to them.
   The board adds two columns to `Join`, right of column L: `Status` and
   `Entschieden am` (see "Retention").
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
`FILE_LINK_DAYS` (default 183) is how long a file link stays valid; it is a
board decision, see "File links" below. `EMAIL_DAILY_LIMIT`,
`EMAIL_DECISION_RESERVE` and `EMAIL_PER_RECIPIENT_DAILY` set the daily email
budget, see "Daily email budget" below.

`ALLOWED_ORIGINS` lists production origins only; local development sets its
own value in `.dev.vars` (see "Local development").

Set secrets (never committed, never appear in `wrangler.toml`):

```bash
npx wrangler secret put RESEND_API_KEY
# paste the key from Resend step 2.4

npx wrangler secret put GOOGLE_SERVICE_ACCOUNT_B64
# paste the base64 of the ENTIRE downloaded service-account JSON file, one line:
#   macOS/Linux: base64 -i path/to/key.json | tr -d '\n'

npx wrangler secret put FILE_LINK_SECRET
# a long random string (32+ characters) that signs the CV/certificate links,
# e.g.: openssl rand -hex 32
# Without it, Join applications fail and /files/ refuses every link.

npx wrangler secret put DECISION_SECRET
# another long random string (32+ characters), shared only with the Sheet's
# script (see below). Without it, /event-decision rejects every request.

npx wrangler secret put NEWSLETTER_SECRET
# another long random string (32+ characters), e.g. openssl rand -hex 32.
# Signs the newsletter confirmation and unsubscribe links. Without it, newsletter
# signups fail and no link is accepted. Changing it later makes every link
# already sent invalid, including the unsubscribe links in old newsletters.
```

`SITE_URL` in `[vars]` is the website the newsletter links point at.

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
  registration already uses two. The Worker keeps the last 10 of the day for
  these emails (see "Daily email budget"). When the limit is reached, the
  Worker answers `email_limit` and the script stops. Run it again later (after
  midnight UTC) for the rest.

## Daily email budget

Resend's free plan sends 100 emails a day. Every Join, Contact and event form
sends two (board notification and auto-reply), a newsletter signup one
(confirmation link), and every confirmed/declined email one. The per-minute
limits in "Security model" can't count per day, so without a budget one
person could use up the day's emails in a few minutes, and the
confirmed/declined emails would fail.

`src/lib/budget.js` counts the Worker's emails per UTC day in one Durable
Object (`EmailBudget`, SQLite storage, binding `EMAIL_BUDGET` in
`wrangler.toml`). Before each email the Worker asks it for a slot:

| Email | May use | If there's no slot |
|---|---|---|
| Board notification (Join, Contact, event) | the shared part: `EMAIL_DAILY_LIMIT` minus `EMAIL_DECISION_RESERVE` (90) | not sent. The row is in the Sheet (and the files in R2); the visitor sees success. |
| Auto-reply (Join, Contact, event) | the shared part, and `EMAIL_PER_RECIPIENT_DAILY` (2) a day per mailbox | not sent; the visitor sees success. |
| Newsletter confirmation | the shared part, and the same 2 a day per mailbox | the visitor gets `daily_limit` (HTTP 429) and the footer form says no more emails can be sent today. |
| Confirmed/declined (`POST /event-decision`) | the whole `EMAIL_DAILY_LIMIT` (100), including the reserve | `email_limit` (HTTP 429); the Sheet's script stops. |

The submission itself is always saved as before; only emails are skipped.
"Mailbox" means the address in lower case without a `+tag`, so
`Erika+1@Example.org` and `erika@example.org` count together. The Durable
Object stores only a SHA-256 hash of it, never the address, and deletes each
day's counts on the next day: at the next reservation, and in any case at the
daily cron (03:17 UTC), which runs this even while retention is switched off.
The privacy notice promises this ("spätestens am folgenden Tag"). A slot counts once reserved, even if Resend then
fails.

Changing the numbers: edit the three values in `wrangler.toml` `[vars]`
(whole numbers; a missing or invalid value falls back to 100, 10 and 2) and
deploy. Lower `EMAIL_DAILY_LIMIT` if the same Resend account also sends
emails some other way (tests, broadcasts, another project), because the Worker
only counts its own. The count starts again at midnight UTC (01:00 in Munich
in winter, 02:00 in summer). If Resend still refuses emails with 429 before the
Worker's count is used up, Resend counts its day differently; lower the limit
a little. Don't set `EMAIL_DECISION_RESERVE` as high as the limit: then the
forms send no emails at all.

If the binding is missing or the Durable Object fails, every email is sent
without counting and the log shows `email_budget_failed` (see "Logs"). A
Cloudflare problem should not cost an application or a decision, and Resend
still applies its own limit.

What the board sees: when the day's share is used up, new applications,
messages and registrations still arrive in the Sheets, but no notification
email comes and the senders get no auto-reply. The Worker's logs show one
`email_budget_exhausted` line per skipped email. Check the Sheets on such a
day.

## File links

The Join form's CV and enrollment certificate are stored in R2. The
notification email and the Sheet get one link per file:

```
https://<worker>/files/<key>?exp=<unix seconds>&sig=<signature>
```

`sig` is an HMAC-SHA256 with `FILE_LINK_SECRET` over `files:<key>:<exp>`. It
binds the file and the expiry, so a link opens that one file and nothing
else, and changing any part of it makes it invalid. Links contain no shared
secret. A link expires `FILE_LINK_DAYS` days after the application (183 days,
the 6-month retention in the privacy notice). A link that claims a later
expiry than `FILE_LINK_DAYS` plus one day is refused, so lowering the value
also shortens links already sent. Members' files are kept (see "Retention"),
so their links expire before the files do; issue a new link as below.

The route answers every bad link (altered, incomplete, expired, signed with
another secret, old `?token=` style) with the same `403 Forbidden`, and logs
`file_auth_rejected` with a short reason code (`missing`, `malformed`,
`bad_signature`, `expired`, `too_far`, `not_configured`), never the key or
the signature. `npm run tail` shows these lines; they can feed an alert later.

### Issuing a new link

For an expired link, or an old `?token=` link from before signed links:

```bash
cd worker
read -rs FILE_LINK_SECRET && export FILE_LINK_SECRET   # paste the secret, Enter
node scripts/sign-file-link.mjs '<old link>'
# or with a bare key: node scripts/sign-file-link.mjs 'join/<id>/cv-...' --base https://mbs-website.<account>.workers.dev
unset FILE_LINK_SECRET
```

The script needs the same `FILE_LINK_SECRET` the Worker has (keep it in the
board's password manager; Cloudflare can't show a secret again). It reads the
secret from the environment only, refuses anything that isn't a file key, and
prints only the new link. Paste it over the old one in the Sheet. `--days <n>`
issues a shorter link, never a longer one than `FILE_LINK_DAYS`. The script
makes no network calls and doesn't check that the file still exists.

### Switching from the old shared token

Before this change every link held the same `ADMIN_FILE_TOKEN`. After the new
version is deployed those links return 403. Then:

1. `npx wrangler secret delete ADMIN_FILE_TOKEN` (the Worker no longer reads it).
2. Re-issue the links in the Sheet's `Join` tab that are still needed with the
   script above. Old notification emails keep their dead links; use the Sheet.

### Revoking links

To revoke every link at once (a link was forwarded, a laptop was lost, a board
member left), rotate the secret:

```bash
openssl rand -hex 32   # new value, store it in the password manager
npx wrangler secret put FILE_LINK_SECRET
```

Every link issued so far stops working immediately. Re-issue the ones still
needed. Single links can't be revoked on their own; they expire after
`FILE_LINK_DAYS`.

## Retention

`src/retention.js` deletes form data after the periods in the privacy notice
(`MBS_LEGAL_DATENSCHUTZ` in `../screens/data.js`) and after board decisions.
A cron trigger in `wrangler.toml` runs it every day at 03:17 UTC.

| What | Rule | Var (days) |
|---|---|---|
| `Events` tab rows | "Event-Datum" at least this many days ago | `EVENT_RETENTION_DAYS` = 181 |
| `Contact` tab rows | timestamp in column A at least this old | `CONTACT_RETENTION_DAYS` = 365 |
| `Join` tab rows with `Status` = `abgelehnt` | "Entschieden am" at least this many days ago; the application's R2 files go with the row | `JOIN_FILE_RETENTION_DAYS` = 181 |
| R2 files under `join/` that no `Join` row refers to | uploaded at least this long ago | `JOIN_FILE_RETENTION_DAYS` = 181 |
| `Newsletter-Abmeldungen` rows | date in column A at least this old | `BLOCKLIST_RETENTION_DAYS` = 365 |

181 days is the shortest 6-month span, so nothing outlives the 6 months the
notice promises. Values from 30 to 3650 are accepted; changing them is a board
decision. The notice counts the 6 months for rejected applications "nach
Abschluss des Auswahlverfahrens", so the job needs the decision date, not the
application date. The block-list period (one year) is a board decision of
16 December 2026; the privacy notice does not mention the block list yet.

### Join tab: what the board has to do

The job tells members from rejected applicants by two columns the board adds
to the `Join` tab and fills in by hand:

- `Status`: `aufgenommen` (accepted) or `abgelehnt` (rejected, and any other
  application that ends without a membership). Upper/lower case and spaces
  around the word don't matter. Anything else, an empty cell included, counts
  as undecided.
- `Entschieden am`: the date of the decision, typed as `16.12.2026` or
  `2026-12-16` (or picked as a Sheets date).

Put both columns **to the right of column L**, e.g. M and N. The Worker writes
each new application into columns A to L, so a column inserted between them
would shift every new row. The header text must be exactly `Status` and
`Entschieden am`; their order doesn't matter.

What the job does with each row:

- `aufgenommen`: kept, with its files, with no time limit. When a membership
  ends, the board deletes the row by hand; the job then deletes the files as
  leftovers (see below), at the latest 181 days after their upload.
- `abgelehnt` with a date at least 181 days ago: the row is deleted, then the
  application's files in R2.
- `abgelehnt` with a newer date: kept for now, counted as `kept`.
- `abgelehnt` without a readable date: kept, counted as `undated`. Add the date.
- anything else: kept, counted as `undecided`. Nothing is ever deleted for
  these rows.

Files: every file of one application sits in `join/<submission id>/`, and the
row's links (columns K and L) contain that id. A row refers to an application
if any of its cells contains the id, so a cleared link cell doesn't expose
the other file. Files of accepted and undecided rows, and of rejected rows not
yet due, are never deleted. A file no row refers to (left over when the Sheet
row could not be written, or after a row was deleted by hand) is deleted 181
days after its upload. If the board works from a notification email whose
application has no `Join` row, add the row by hand (with the two links from
the email), or the files count as leftovers. Don't turn the link cells into
formulas such as `HYPERLINK()`: the job reads the cell values.

The file part depends on the `Join` part. If the `Join` tab can't be read, the
`Status` or `Entschieden am` header is missing (`header_missing`) or appears
twice (`header_ambiguous`), the rows changed during the run, or the row
deletion fails, the job deletes **no file at all** and logs
`"joinFiles":{"error":"skipped_join_failed"}`.

### Newsletter block list

Rows of `Newsletter-Abmeldungen` whose date in column A (same formats as in
"Newsletter" below) is at least 365 days old are deleted. Rows without a
readable date are kept (`undated`). A row whose hash still appears in column F
of `Newsletter` is kept as well (`listed`): that `Newsletter` row is a
leftover of a failed deletion, and the block-list entry is what keeps it out
of a send. The job reads only column F of `Newsletter`, never the addresses.
`Newsletter` rows themselves are not touched: the notice ties their deletion
to the unsubscribe (the Worker deletes them then).

### Switches and logs

Switches in `wrangler.toml`, both off by default:

- `RETENTION_ENABLED`: only `"true"` runs the job. Anything else logs
  `{"event":"retention_run","mode":"disabled"}` and does nothing else.
- `RETENTION_DRY_RUN`: anything but `"false"` reads and counts but deletes
  nothing.

Each run logs one line with counts only, for example
`{"event":"retention_run","mode":"dry-run","events":{"due":3,"deleted":0,"kept":40,"undated":0},...,"join":{"due":2,"deleted":0,"kept":1,"undated":1,"accepted":12,"undecided":3},"joinFiles":{"due":5,"deleted":0,"kept":30,"undated":0,"orphans":1},"blockList":{"due":2,"deleted":0,"kept":8,"undated":0,"listed":0}}`.
`orphans` is how many of the due files belong to no row. If a part fails, the
event is `retention_failed` (an alert can match on it) and that part shows
only an error code (`{"error":"sheets_values_get_failed","status":500}`); the
others still run (except the file part, see above). Sheet deletions are one
`batchUpdate`, bottom-up, so a failure deletes nothing in that tab. The header
row is never deleted. Just before deleting, the job reads the tab again; if
anything changed since the first read, it deletes nothing there and reports
`rows_changed`. Still, don't sort or delete rows in the Sheets while the job
runs (04:17 Munich time in winter, 05:17 in summer).

To switch it on (a person with Cloudflare access does this):

1. Add the `Status` and `Entschieden am` columns and fill them in for every
   existing `Join` row (see above).
2. Set `RETENTION_ENABLED = "true"`, keep `RETENTION_DRY_RUN = "true"`, deploy.
3. Run `npm run tail` around 03:17 UTC and check the counts against the Sheets
   and the bucket.
4. Set `RETENTION_DRY_RUN = "false"` and deploy again.

## Newsletter

Double opt-in, because § 7 UWG needs provable prior consent for advertising
email:

1. The footer form posts to `/submit` (`formType=newsletter`) with the
   consent text version the visitor saw (`window.MBS_NEWSLETTER_CONSENT_VERSION`
   in `../screens/data.js`). The Worker only accepts its own
   `NEWSLETTER_CONSENT_VERSION` (`src/lib/newsletter.js`). It writes nothing
   to the Sheet and does not email the board; it sends one neutral email to
   the address with a link to `/newsletter/?lang=..#t=<token>`. The token is
   signed with `NEWSLETTER_SECRET` (HMAC-SHA256) and holds the address,
   language, signup time, consent version and an expiry 48 hours later. It
   sits after `#`, so GitHub Pages never receives it.
2. Opening the link does nothing (mail scanners open links). The page
   (`../screens/NewsletterScreen.jsx`, noindex, no analytics) shows a
   "Confirm" button, which posts the token to `POST /newsletter/confirm`.
   The Worker checks signature, expiry and version, reads the two newsletter
   tabs, and appends one row to `Newsletter`: address, signup time,
   confirmation time, language, consent version, and the SHA-256 hash of the
   lower-cased address. That row is the consent proof.
3. Confirming twice adds no second row: before writing, the Worker looks for
   a row with the same hash confirmed after the address's latest unsubscribe.
   Two clicks in the same instant could both pass that check; the page
   disables its button while the first one runs.

Unsubscribing:

- `unsubscribeUrl(env, email, lang)` in `src/lib/newsletter.js` builds a
  signed link to `/newsletter/unsubscribe/?lang=..#u=<token>`, one per address,
  which never expires. Every newsletter email must contain the recipient's
  own link. `scripts/newsletter-links.mjs` makes them:

  ```bash
  cd worker
  read -rs NEWSLETTER_SECRET && export NEWSLETTER_SECRET   # paste the secret, Enter
  pbpaste | node scripts/newsletter-links.mjs > links.csv   # rows copied from the Newsletter tab
  # or one address: node scripts/newsletter-links.mjs erika@example.org
  unset NEWSLETTER_SECRET
  ```

  Copy columns A to D of the `Newsletter` tab first. The output is a CSV with
  `E-Mail` and `Abmeldelink` for a mail merge; the language comes from column
  D. The script makes no network calls and reads the secret only from the
  environment. Delete `links.csv` after the send: the links are personal.
- The page's button posts to `POST /newsletter/unsubscribe`, which appends the
  date and the hash (never the address) to `Newsletter-Abmeldungen`. A second
  click on the same link adds no second row, unless the address was confirmed
  again in between.
- Then the Worker deletes every row of that address in `Newsletter` (board
  decision: no consent proof is kept after an unsubscribe). It finds the rows
  by the hash in column F. If the deletion fails, the unsubscribe still counts
  (the block list wins), the log shows `newsletter_row_delete_failed`, and a
  person deletes the row by hand; a later click on the same link tries again.
  Before every send, still leave out any row whose address was unsubscribed
  after that row's confirmation (a leftover from a failed deletion), for
  example with a column
  `=IF(MAXIFS('Newsletter-Abmeldungen'!A:A; 'Newsletter-Abmeldungen'!B:B; F2) > C2; "abgemeldet"; "")`.
- Block list rule: an unsubscribe wins over every confirmation that is not
  newer. A confirmation link signed before the unsubscribe is refused
  ("unsubscribed"). A new signup made more than an hour after the unsubscribe
  and then confirmed is new consent and adds a new row. The hour covers the
  last Sunday of October, when one Munich hour happens twice and the Sheet's
  times can't tell the order. The same rule applies to any future import:
  only add an address if it has a confirmation newer than its latest
  unsubscribe.
- Unsubscribe requests by email are handled the same way: the board adds the
  date and the address's hash to `Newsletter-Abmeldungen` (any SHA-256 tool,
  address trimmed and lower-cased first) and takes the row off the list as
  above (the Worker only deletes rows itself when the unsubscribe link is
  used). The date may be typed as `2026-12-16 10:00`, `16.12.2026 10:00`,
  `16.12.2026` or `2026-12-16`; a date without a time counts as the end of that
  day. A row for the address whose date the Worker can't read blocks every
  confirmation until the date is fixed.

When the consent wording next to the checkbox changes, set a new date in
`NEWSLETTER_CONSENT_VERSION` (`src/lib/newsletter.js`),
`window.MBS_NEWSLETTER_CONSENT_VERSION` (`../screens/data.js`) and
`test/helpers.js`, and update the text fingerprint in
`test/newsletter.test.js`. Links sent before the change stop working, and
those visitors have to sign up again.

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
production. The production `ALLOWED_ORIGINS` in `wrangler.toml` does not
include that origin. `.dev.vars.example` sets
`ALLOWED_ORIGINS=http://localhost:8765`, and under `wrangler dev` a value in
`.dev.vars` overrides the one in `wrangler.toml`. If you serve the site on
another port, change it in your `.dev.vars`, not in `wrangler.toml`. Opening the site by double-clicking the HTML files (`file://`)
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
Resend or Cloudflare. `test/shims/` lets Node load the Durable Object class,
which imports the runtime module `cloudflare:workers`; `test/budget.test.js`
runs that class on Node's built-in SQLite (`node:sqlite`, Node 22.13 or later;
those tests are skipped on older versions). `test/options.test.js` also fails if the dropdown
values in `../screens/data.js` change without `src/lib/options.js`.

## Deploy

```bash
npm ci
npm run deploy
```

`package-lock.json` pins the exact Wrangler version; `npm ci` installs exactly
that. The rate limiting bindings in `wrangler.toml` need Wrangler 4.36 or
later.

The `[[migrations]]` entry (tag `v1`) creates the `EmailBudget` Durable Object
class on the first deploy that includes it; later deploys skip it. Never edit
or delete an applied migration. Renaming or removing the class needs a new
entry with a new tag, or the deploy fails (or, for `deleted_classes`, the
counts are deleted). To check the config without uploading anything:
`npx wrangler deploy --dry-run --outdir <some temp dir>`.

This publishes to `https://mbs-website.<your-account>.workers.dev`. Confirm
that exact URL matches the production branch of `window.MBS_API_BASE` in
`../screens/data.js` — if your Worker subdomain differs, update it there and
rerun `../build/build.py` and `../build/build_single.py`.

## Security model

- **CORS** (`ALLOWED_ORIGINS` in `wrangler.toml`) only stops a browser from
  letting some *other* website's page call this endpoint silently on a
  visitor's behalf. It does **not** stop a direct `curl`/script call with a
  forged `Origin` header — CORS is enforced by browsers, not by this server.
- `lib/ratelimit.js` limits `/submit` per visitor IP and per address an
  auto-reply goes to (the newsletter routes share the IP limit), using Cloudflare's rate limiting bindings (the
  `[[ratelimits]]` entries in `wrangler.toml`). A request over the limit gets
  HTTP 429 with `error: "rate_limited"`, and the forms tell the visitor to
  wait a minute. The address is hashed before it is used as a limiter key.
  On top of that, the daily email budget ("Daily email budget") caps the
  emails per UTC day, in total and per mailbox.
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
- Uploaded files (`GET /files/:key`) are never public. Each link is signed
  for one file and expires (see "File links"); signatures are compared in
  constant time. Files are always sent as downloads, with `nosniff` and
  `no-store`, and without CORS headers. A signed link is still a bearer link:
  whoever has it can open that one file until it expires, and the Worker
  can't tell who opened it. Cloudflare Access in front of `/files/*` would add
  a login per board member, per-person revocation and an access log; it needs
  account setup and a board decision, and is not implemented here.

## Logs

Every failure and every refused request writes one JSON line, for example
`{"event":"sheet_append_failed","form":"join","name":"ProviderError","status":500,"code":"sheets_append_failed"}`.
The event names are listed in `src/lib/log.js` (`LOG_EVENTS`); alerts should
match on them. A line holds at most the event, the form type, the route, the
limiter's name, which email it is about (`mail`), an HTTP status, a short code
and an error class name.

The daily email budget ("Daily email budget") adds two events:

- `email_budget_exhausted` (warning): one email was not sent. `code` is
  `daily` (today's emails are used up) or `recipient` (this mailbox had its
  2 for today); `mail` is `notification`, `auto_reply`, `confirmation` or
  `decision`; `form` or `route` says where. Example:
  `{"event":"email_budget_exhausted","code":"daily","form":"join","mail":"notification"}`.
  An alert on `code` `daily` with `mail` `notification` tells the board to
  look in the Sheets for submissions that came without an email.
- `email_budget_failed` (error): the budget could not be asked (`code`
  `missing`, `error` or `bad_answer`), and the email was sent without counting. It never
holds form content, email addresses, IPs, limiter keys, tokens or the text of
an error from Google or Resend, which can quote any of those. Responses to the
browser carry only fixed codes such as `delivery_failed` or `server_error`.

`wrangler.toml` turns on Workers Logs with invocation logs off, so Cloudflare
stores these lines but not request URLs, headers or IPs. `npm run tail` streams
live requests, including URLs and headers, to your terminal; that output is
not stored.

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
  auto-reply goes out; the logs show an `auto_reply_failed` line with
  Resend's status code. `resend-templates/`
  holds copies of all six templates, so update Resend and the copy together.
- File size cap is 10 MB per file (`lib/validate.js`'s `MAX_FILE_BYTES`);
  raise it there if needed.
