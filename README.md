# Isar Case Club — local website

Thirteen pages and a 404 page wired into a browsable website, **bilingual (English EN-GB + German)**,
with the cross-university positioning from the copy deck (v1.0). Every nav item,
logo, and in-page button loads a real page; the event dialog opens, closes on Esc,
and can be deep-linked. The site itself fetches nothing from the internet — React
and both webfonts are vendored locally. Two exceptions: the Join, Event
registration, Contact and Newsletter forms post to a small external backend (see `worker/README.md`),
and every page except the 404 page and the two newsletter link pages loads
Cloudflare's Web Analytics beacon — cookie-free, no visitor-level tracking, see
`datenschutz/index.html` for the privacy-policy section and `build/build.py`'s
`PAGE` template for the script tag itself.

**Language switch.** The header carries a DE/EN tab. Both languages ship inside every
page (`screens/data.js` holds `MBS_CONTENT.en` and `MBS_CONTENT.de`). The switch
stores the choice in `localStorage` and reloads the page in the new language, and
the choice carries across page loads. The Impressum and Datenschutzerklärung stay
German in both languages. The home hero shows the "Isar Case Club"
wordmark in both languages.

A bracket — `[X]`, `[date]` — marks a board placeholder the deck says must not be
invented. The current copy has none left. In the legal texts a `[...]` run renders
with a dashed gold underline (`.mbs-ph` in `site.css`), so a new fill-in there is
visibly one.

## Open it

**Double-click `index.html`.** No server, no build step, no connection needed — the
pages carry their own React and fonts, and nothing is loaded over XHR. Asset
paths in the pages are relative, and `site.js` points links at each folder's
`index.html` when the page is opened from disk.

If your browser is locked down for local files (some Chrome policies block scripts on
`file://`), or you want clean URLs or access from another device, serve it instead:

```bash
/Users/np/projects/mbs-website/serve.sh
```

## Pages

Every page but the home page is a folder with an `index.html`, so the site has
clean URLs (`/about/`). The list is `PAGES` in `build/build.py`; the matching
routes are `window.MBS_ROUTES` in `site.js`.

| File | Page |
|---|---|
| `index.html` | Home |
| `about/index.html` | About — who we are, formats, partner projects, programme, events, teams |
| `calendar/index.html` | Events — month calendar and event list |
| `membership/index.html` | Membership, with FAQ |
| `for-companies/index.html` | For Companies |
| `team/index.html` | Team |
| `join/index.html` | Join ICC — the application form, with validation + success state |
| `register/index.html` | Event registration — `/register/?for=<event id>` |
| `contact/index.html` | Contact — contact form and links |
| `impressum/index.html` | Impressum — German only |
| `datenschutz/index.html` | Datenschutzerklärung — German only |
| `newsletter/index.html` | Newsletter confirmation, opened from the double opt-in email |
| `newsletter/unsubscribe/index.html` | Newsletter unsubscribe, opened from a link in a newsletter email |
| `404.html` | Page not found — static, both languages, no JavaScript |

The two newsletter pages are opened from personal links: they are marked
`noindex` and load no analytics. The Impressum and Datenschutzerklärung carry
their full text as static HTML too (read from `MBS_LEGAL_IMPRESSUM` and
`MBS_LEGAL_DATENSCHUTZ` in `screens/data.js`), so they are readable without
JavaScript. Without JavaScript every page also shows a small footer with links
to both legal pages.

Interactive bits worth clicking: event rows on Events and About open the event
dialog; `?event=<id>` opens one directly; the dialog's button leads to the
registration form. The Join, Contact and registration forms validate and switch
to a success state. The footer newsletter form asks the visitor to confirm by
email (double opt-in, see `worker/README.md`).

## How it is put together

```
index.html, */index.html     one generated page per screen, plus 404.html
site.css                     site-owned layer: AA contrast, responsive grid, focus
site.js                      nav id → URL routing, ?event= deep link
screens/_patches.jsx         site fixes to design-system components (see below)
screens/                     the screen sources (JSX), data.js, events.js (generated)
events.json                  the event list (see "Posting an event")
design-system/               styles.css, base.css, tokens/, _ds_bundle.js
assets/                      ICC logos (SVG + PNG), favicons, social preview, photos
fonts/fonts.css              Fraunces + DM Sans, embedded as data URIs
vendor/                      react, react-dom (production builds); babel (build only)
THIRD_PARTY_NOTICES.md       licences of the vendored code, fonts and icons
build/build.py               regenerates the pages (and 404.html) from screens/
build/compile_jsx.js         compiles the JSX for build.py (Node + vendor/babel.min.js)
build/publish.py             copies only what visitors need into _site/
.github/workflows/pages.yml  builds _site/ and deploys it to GitHub Pages
build/make_logo.py           rebuilds the ICC logo SVGs from Fraunces (see its docstring)
build/build_single.py        bundles the main pages into one portable file in dist/
build/extract_assets.py      re-extracts vendor/babel.min.js and fonts/ from the design system
build/check_secrets.py       secret scan, see "Checks on pull requests"
.github/workflows/ci.yml     checks on pull requests
worker/                      the form backend (Cloudflare Worker), see worker/README.md
```

Each page inlines the patch layer, one screen, and a small shell (header, footer,
event dialog) into a single `<script>` block. `build.py` compiles their JSX to plain
JavaScript once, at build time (`build/compile_jsx.js` runs the vendored Babel in
Node), so visitors download neither Babel nor JSX, and the pages load React's
production builds. Keeping all three in one script keeps them in one lexical scope,
which they need — every screen destructures the same design-system names.

Every page carries a Content Security Policy as a `<meta>` tag (GitHub Pages cannot
send headers), written by `build.py`. It allows the site's own files, the page's one
inline script and two inline styles by SHA-256 hash, fonts and images as `data:`,
the Cloudflare Web Analytics script and beacon endpoint, and the form backend
(deployed and local Worker). A new inline script or style, an inline `style="…"`
attribute in generated HTML, or a new external host is blocked until the policy in
`build.py` allows it. `frame-ancestors` has no effect in a `<meta>` tag, so the
pages do not set it. Opened from disk, Chrome treats `'self'` as matching local
files, so double-click still works under the policy.

### The two site-owned files

`_ds_bundle.js` and `screens/*.jsx` are vendored copies that a design-system refresh
overwrites wholesale. So the fixes this site needs live in two files that a refresh
never touches:

- **`site.css`** — the responsive grid classes the screens compose with, the
  header, and the browser surfaces: focus ring, skip link, selection, caret,
  scrollbar. It defines no colours: every colour value lives once in
  `design-system/tokens/colors.css` under a semantic name (`--mbs-primary`,
  `--mbs-primary-deep`, `--mbs-accent`, `--mbs-accent-text`, …), already at its
  AA-safe value. Antique gold is a fill, rule and icon colour on light grounds;
  gold *text* there uses `--mbs-accent-text`, small gold text on green uses
  `--mbs-accent-on-dark`. The emails in `worker/` can't use CSS variables and
  carry the same hex values inline.
- **`screens/_patches.jsx`** — replaces about a dozen design-system components on the
  shared namespace before any screen reads it. Navigation and footer links became real
  `href`s, the event dialog got dialog semantics and a focus trap, form labels got
  bound to their controls, four cards stopped skipping a heading level, and the event
  rows became keyboard-operable. Each patch carries a comment saying what it fixes.

A refreshed design system that fixes any of these upstream makes the matching patch
redundant — delete it from `_patches.jsx` and its export, then rebuild.

The original mockups in `~/Downloads/MBS Design System/mockups/` load React and Babel
from unpkg.com and the fonts from Google Fonts, and their navigation is stubbed out
(`go={()=>{}}`). Both are fixed here.

## Publishing

The repository is public. The domain should still serve only the website, not
`worker/`, `build/`, `screens/*.jsx` or the Markdown notes. So the site is
published from a folder built for visitors rather than from the repo root:

1. `python3 build/build.py` writes the pages, including `404.html`.
2. `python3 build/publish.py` copies into `_site/` (git-ignored) every page,
   every local file those pages reference (scripts, stylesheets and what they
   import, images, fonts), `CNAME`, and `THIRD_PARTY_NOTICES.md` as
   `third-party-notices.txt`, because the font licence asks that it travel
   with the fonts. Nothing else. It stops with a list if a referenced file is
   missing, and refuses to publish anything under `worker/`, `build/`,
   `dist/` or `.claude/`, or any `.jsx`, `.md` or `.py` file.
3. `.github/workflows/pages.yml` runs both steps on GitHub and deploys
   `_site/` with GitHub Pages' artifact deployment.

Check locally with `python3 -m http.server 8807 --directory _site`.

**Until someone switches the Pages source, the live site is still published
from the repo root, and the workflow only runs when started by hand.** To
switch, someone with admin rights on the repository:

1. Pins the two actions in `.github/workflows/pages.yml`: replace each
   `<PIN-SHA>` with the full commit SHA of the latest release of
   `actions/upload-pages-artifact` and `actions/deploy-pages` (from each
   repository's Releases page), and write the version in the comment.
   Commit and push.
2. Opens the repository on GitHub, then **Settings → Pages → Build and
   deployment → Source** and chooses **GitHub Actions**.
3. Opens **Actions → Publish site → Run workflow**, branch `main`, **Run
   workflow**, and waits for both jobs to finish.
4. Checks that the site loads and that
   `https://isar-case-club.com/worker/README.md` returns 404, and
   that **Settings → Pages → Custom domain** still shows
   `isar-case-club.com` with **Enforce HTTPS** ticked.
5. Uncomments the `push:` trigger in `pages.yml` and pushes, so every push to
   `main` publishes again.

To go back, set the source to **Deploy from a branch**, branch `main`, folder
`/ (root)`.

The privacy notice's hosting section stays correct: the site is still served
by GitHub Pages, only the files it serves change.

## One file to send someone

`build/build_single.py` bundles React, both webfonts, the design system, the
logo and the eight main screens (the seven in the navigation, plus Join) — JSX
compiled the same way — into a single 2.8 MB
`dist/mbs-website-standalone.html` with no external references at all. `dist/` is
git-ignored, so the bundle is never published with the site:

```bash
python3 /Users/np/projects/mbs-website/build/build_single.py
```

That file opens by double-click, needs no server and no network, and can be
emailed or put behind any URL. Navigation switches to hash routes
(`#/about`, `#/calendar`, …); `#/calendar?event=<id>` still deep-links into an
event dialog. The bundle has no legal, registration or newsletter pages; its
event dialog button opens Join. Rebuild it after any change to `screens/` or
`site.css` — it does not update itself when `build.py` runs.

## Posting an event

1. Add an entry to `events.json`. Separate several events with a comma. All
   fields are required except `capacity`:

   ```json
   [
     {
       "id": "case-night-2027-01",
       "iso": "2027-01-20",
       "time": "18:30–21:00",
       "location": "Venue, street",
       "capacity": 30,
       "access": "all",
       "registration": "open",
       "en": { "tag": "Case Night", "title": "…", "teaser": "…", "about": "…", "expect": "…", "audience": "…" },
       "de": { "tag": "Case Night", "title": "…", "teaser": "…", "about": "…", "expect": "…", "audience": "…" }
     }
   ]
   ```

   Optional, for a fuller event page: a top-level `"address"`, and in both
   `"en"` and `"de"` any of `subtitle`, `topics` (list of texts), `plus`,
   `schedule` (`[["18:45", "Doors open"], …]`), `speaker`
   (`{"name", "role", "bio"}`), `details` (`[["Language", "German"], …]`),
   `venueNote` and `faq` (`[{"q": "…", "a": "…"}]`). Each one must be in both
   languages or in neither. Text in `[brackets]` shows as a placeholder.
   `kaminabend-2027-01` in `events.json` uses all of them.

   Never change an `id` once it's published: links and the Sheet refer to it.
   `capacity` is only shown, places are not counted. `time` must be start and
   end with a long dash, like `18:30–21:00`: the calendar file is made from it.
2. Run `python3 build/build.py`. It stops and lists any mistakes in
   `events.json`. Otherwise it also updates `screens/events.js` (site) and
   `worker/src/events.js` (form backend). Don't edit those two by hand.
3. Commit everything, including both generated files, and push to `main`.
   The Worker needs the new list too. If the Worker is connected to this
   repository through Cloudflare's Git integration (the Worker's Settings ->
   Builds in the Cloudflare dashboard), the push to `main` deploys it;
   otherwise deploy it by hand (see "Deploy" in `worker/README.md`). Until both
   the site and the Worker are updated, a new event can be rejected as unknown.

The event then appears in the calendar (the next one also beside it), and its
"Register now" button opens its event page, `/register/?for=<id>`: details,
schedule, venue, FAQ and the form. That link can be shared directly, e.g. on Instagram.

- **Fully booked:** set `"registration": "full"`. **Stop registration:** `"closed"`.
  It also closes by itself the day after the event. Rebuild and publish after
  a change.
- **Members only:** set `"access": "members"`. Membership is self-declared (the
  site has no login), so check it when confirming places.
- **Registrations** land in their own Sheet ("Munich Business
  Society Event-Anmeldungen", tab `Events`) with the status `offen`.
  The automatic email (Resend templates `event-received-de` and `-en`, which
  must be published) shows the event details but only confirms receipt. The board sets the status to
  `zugesagt` or `abgesagt` and sends the emails from the Sheet's **ICC Events**
  menu (setup: `worker/README.md`).
- **Custom text per event (optional):** add `"confirmNote"` and/or
  `"declineNote"` to both `"en"` and `"de"`. Each is one paragraph of up to 600
  characters, shown in the confirmed or declined email. Don't put anything
  confidential there (door codes, private links): it isn't shown on the site,
  but the repository is public, so anyone can read `events.json`.

## Changing things

Edit the copies in `screens/`, then regenerate:

```bash
python3 /Users/np/projects/mbs-website/build/build.py
```

The build needs Python 3 and Node (any current version; it compiles the JSX with
the vendored `vendor/babel.min.js`, no npm packages).

- **Legal texts:** the Impressum and Datenschutzerklärung are `MBS_LEGAL_IMPRESSUM`
  and `MBS_LEGAL_DATENSCHUTZ` in `screens/data.js`. They are linked from the
  footer and from the privacy notes on the Join, registration and newsletter
  forms. When something they describe changes (a provider, a retention period,
  the board), update the text there and rebuild: `build.py` writes both the
  React page and the static copy from it.
- **Social links:** the LinkedIn and Instagram addresses are in `ui.social` in
  `screens/data.js`, once under `en` and once under `de`. The footer, About and
  Contact read them from there. In the footer, an entry without `href` shows
  as *in preparation* instead of a link.

To pull a fresh design system — **tokens and the component bundle only**. The
`screens/` and `screens/data.js` in this repo are project-owned now (bilingual copy,
the new page structure), so the old snippet that copied `ui_kits/website/*.jsx` over
them would wipe the whole site — don't. Refresh just the system:

> **Careful since the Isar Case Club rebrand:** the folder below still holds the
> old navy and gold tokens and the old logos. Copying it over this repo
> would bring back `--mbs-navy`/`--mbs-gold` (which nothing here defines any
> more) and the deleted logo files. Only run this once the design system itself
> has been rebranded, and keep `tokens/colors.css`, `tokens/elevation.css` and
> the `assets/icc-*` files from this repo.

```bash
cd "/Users/np/Downloads/MBS Design System" && cp styles.css base.css _ds_bundle.js /Users/np/projects/mbs-website/design-system/ && cp tokens/*.css /Users/np/projects/mbs-website/design-system/tokens/ && cp assets/* /Users/np/projects/mbs-website/assets/
```

Then restore the local font override (that copy overwrites it) and rebuild:

```bash
cd /Users/np/projects/mbs-website && printf '@import url("../../fonts/fonts.css");\n' > design-system/tokens/fonts.css && python3 build/extract_assets.py && python3 build/build.py
```

## Checks on pull requests

`.github/workflows/ci.yml` runs on every pull request and on every push to a
branch other than `main`. It deploys nothing and uses no secrets. Its jobs:

- **worker-tests**: `npm ci --ignore-scripts` and `npm test` in `worker/`
  (Node.js 22 or later).
- **site-build**: runs `python3 build/build.py` (Python and Node) and fails if that changes any
  file. Rebuild and commit the generated pages together with their sources.
- **secret-scan**: `python3 build/check_secrets.py` looks for API keys, private
  keys and tokens in tracked files; its tests are in
  `build/test_check_secrets.py`. If it reports a real key, rotate the key:
  removing it in a later commit leaves it in the git history.
- **npm-audit**: `npm audit --audit-level=high` in `worker/`. It can turn red
  because of a new advisory without any change here, so it warns but should
  not be a required check.

The same checks locally:

```bash
python3 build/build.py && git status --porcelain
python3 -m unittest discover -s build -p 'test_*.py' && python3 build/check_secrets.py
(cd worker && npm ci --ignore-scripts && npm test && npm audit --audit-level=high)
```

## Known gaps

- **Few photos.** The site has the Munich skyline on the home page and the
  three board portraits on Team. There are no event photos or partner logos
  yet. The design system's own README asks that gaps not be filled with stock
  imagery.
- **No statutes page.** The footer has no Satzung link. Add a page and a
  footer entry (`footerCols` in `screens/data.js`) once the statutes are ready
  to publish.
- **The forms post to the Worker.** Join, Event registration, Contact and
  Newsletter only work while the Worker is set up and deployed — see
  `worker/README.md` for the accounts and secrets it needs, the Sheets it writes
  to, its tests, the signed links to uploaded files, the daily retention job
  (off until someone turns it on in `wrangler.toml`) and its logs. If a
  submission fails, the visitor sees the "something went wrong, email us
  directly" message rather than a false success.
- **Sending the newsletter is not built.** The site and the Worker collect
  confirmed addresses and offer unsubscribe links; the tool that sends the
  newsletter does not exist yet (see "Newsletter" in `worker/README.md`).
