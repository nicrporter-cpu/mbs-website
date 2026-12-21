#!/usr/bin/env python3
"""Generate the Isar Case Club website pages.

Each page is one HTML file that inlines the shared patch layer, exactly one screen
from ../screens, and a small shell (header, footer, event dialog) in one <script>.
The JSX in those three is compiled to plain JavaScript here, at build time, by
build/compile_jsx.js (Node, using the vendored vendor/babel.min.js), so visitors
download neither Babel nor JSX. They stay in one inline script on purpose: the
patch layer, the screen and the shell share one lexical scope, and every screen
destructures the same design-system names, so a second page script declaring them
again would collide.

Asset paths in the pages are relative to the page, so a page opened from disk
(file://) finds its CSS and scripts too; site.js does the same for links.

Every page carries a Content Security Policy in a <meta> tag (GitHub Pages
cannot send headers). The inline script and styles are allowed by their SHA-256
hash, computed below from the exact text written to the page.

The two legal pages also get their full text as static HTML inside #root, read
from the same constants in screens/data.js (see legal_html below), so § 5 DDG
details are readable before, and without, any script running.

Run after changing anything in ../screens:  python3 build/build.py
"""

import base64
import datetime
import hashlib
import html
import json
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SCREENS = ROOT / 'screens'
PATCHES = SCREENS / '_patches.jsx'

# Initial <meta description> (English; JS updates it on lang switch, same as the title).
DESCRIPTION = "Munich's first cross-university case club."

# output path (relative to the repo root), nav id, screen component, initial
# <title> (English; JS updates on lang switch), JSX element for the screen.
# Every screen takes the active-language content object C, computed in the
# shell. Every page but the home page writes to <name>/index.html rather than
# <name>.html, so the site serves clean, extension-less URLs (GitHub Pages
# serves a directory's index.html for both /name and /name/) — see
# window.MBS_ROUTES in site.js, which every internal link is built from.
PAGES = [
    ('index.html',              'home',       'HomeScreen',       "Munich's first cross-university case club",
     '<HomeScreen C={C} />'),
    ('about/index.html',        'about',      'AboutScreen',      'About',
     '<AboutScreen C={C} openEvent={openEvent} />'),
    ('calendar/index.html',     'calendar',   'CalendarScreen',   'Events',
     '<CalendarScreen C={C} openEvent={openEvent} />'),
    ('membership/index.html',   'membership', 'MembershipScreen', 'Membership',
     '<MembershipScreen C={C} />'),
    ('for-companies/index.html', 'companies', 'CompaniesScreen',  'For Companies',
     '<CompaniesScreen C={C} />'),
    ('team/index.html',         'team',       'TeamScreen',       'Team',
     '<TeamScreen C={C} />'),
    ('join/index.html',         'join',       'JoinScreen',       'Apply for membership',
     '<JoinScreen C={C} />'),
    ('register/index.html',     'register',   'RegisterScreen',   'Event registration',
     '<RegisterScreen C={C} />'),
    ('contact/index.html',      'contact',    'ContactScreen',    'Contact',
     '<ContactScreen C={C} />'),
    ('impressum/index.html',    'impressum',  'ImpressumScreen',  'Impressum',
     '<ImpressumScreen C={C} />'),
    ('datenschutz/index.html',  'datenschutz', 'DatenschutzScreen', 'Datenschutzerklärung',
     '<DatenschutzScreen C={C} />'),
    ('newsletter/index.html',   'newsletter', 'NewsletterScreen', 'Newsletter',
     '<NewsletterScreen C={C} mode="confirm" />'),
    ('newsletter/unsubscribe/index.html', 'unsubscribe', 'NewsletterScreen', 'Unsubscribe from the newsletter',
     '<NewsletterScreen C={C} mode="unsubscribe" />'),
]

# Pages opened from a personal link in an email (the newsletter confirmation
# and unsubscribe links, see worker/src/newsletter.js). They are kept out of
# search engines and get no analytics script, and without JavaScript they say
# that the button needs it (in both languages, like every visitor text).
LINK_PAGES = {'newsletter/index.html', 'newsletter/unsubscribe/index.html'}
LINK_PAGE_ROBOTS = '\n<meta name="robots" content="noindex, nofollow">'
LINK_PAGE_NOSCRIPT = '''<noscript><main id="main" class="mbs-static-legal">
<h1>Newsletter</h1>
<p lang="en">Confirming or cancelling the newsletter on this page needs JavaScript. Please turn it on and open the link again, or email munichbusinesssociety@gmail.com from the address concerned.</p>
<p lang="de">Zum Bestätigen oder Abmelden des Newsletters braucht diese Seite JavaScript. Bitte aktiviere es und öffne den Link noch einmal, oder schreib von der betroffenen Adresse an munichbusinesssociety@gmail.com.</p>
</main></noscript>'''

SHELL = '''
/* ---------- page shell -----------------------------------------------------
   Navigation is plain hrefs (see screens/_patches.jsx), so the header works
   without JavaScript and every nav item is keyboard reachable. The event
   dialog's button links to the registration form for that event.

   Both languages ship in data.js; the shell holds the active language in state,
   the header's DE/EN tab flips it in place, and the choice persists in
   localStorage so it carries across page loads. */

const ROUTES = window.MBS_ROUTES;
const ACTIVE = '__ACTIVE__';

function Page() {
  const lang = window.MBS_GET_LANG();
  const C = window.MBS_CONTENT[lang];
  /* Full reload rather than an in-place re-render: persist the choice, then
     reload so the whole page — including anything outside React's tree —
     comes back fresh in the new language. */
  const setLang = l => { window.MBS_SET_LANG(l); window.location.reload(); };

  const [eventId, setEventId] = React.useState(window.MBS_INITIAL_EVENT);
  const ev = C.events.find(e => e.id === eventId);

  const openEvent = id => { setEventId(id); window.MBS_SET_EVENT_PARAM(id); };
  const closeEvent = () => { setEventId(null); window.MBS_SET_EVENT_PARAM(null); };

  React.useEffect(() => {
    document.documentElement.lang = lang;
    document.title = 'Isar Case Club, ' + C.title[ACTIVE];
    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute('content', C.brand.metaDescription);
  }, [lang]);

  React.useEffect(() => {
    if (!ev) return;
    const onKey = e => { if (e.key === 'Escape') closeEvent(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [ev]);

  const dlg = C.ui.dialog;
  const evState = ev && window.MBS_EVENT_STATE(ev);

  return (
    <div style={{ position: 'relative' }}>
      <a className="mbs-skip" href="#main">{C.ui.skip}</a>
      <SiteHeader links={C.nav} active={ACTIVE} logoSrc={window.MBS_URL('/assets/icc-logo.svg')} logoShortSrc={window.MBS_URL('/assets/icc-logo-short.svg')}
        applyLabel={C.ui.join} lang={lang} setLang={setLang} ui={C.ui} />
      <main id="main">
        __SCREEN__
      </main>
      <SiteFooter logoSrc={window.MBS_URL('/assets/icc-logo.svg')} logoAlt="Isar Case Club" descriptor={C.brand.footerDescriptor} columns={C.ui.footerCols} social={C.ui.social}
        newsletter={C.ui.newsletter} inPrep={C.ui.inPrep}
        copyright={C.ui.copyright} tagline={C.brand.tagline} />
      {ev && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300 }}>
          <Modal tag={ev.tag} title={ev.title} onClose={closeEvent} closeLabel={dlg.close}
            meta={[ev.date, ev.time, ev.location]}
            footer={evState === 'open'
              ? <Button variant="gold" block href={ROUTES.register + '?for=' + encodeURIComponent(ev.id)}>{dlg.cta}</Button>
              : <Button variant="gold" block disabled>{dlg[evState]}</Button>}>
            <h3 style={{ fontFamily: 'var(--mbs-font-sans)', fontSize: '14px', margin: '0 0 8px' }}>{dlg.about}</h3>
            <p style={{ fontSize: '14px', lineHeight: 1.8 }}>{ev.about}</p>
            <h3 style={{ fontFamily: 'var(--mbs-font-sans)', fontSize: '14px', margin: '24px 0 8px' }}>{dlg.expect}</h3>
            <p style={{ fontSize: '14px', lineHeight: 1.8 }}>{ev.expect}</p>
            <h3 style={{ fontFamily: 'var(--mbs-font-sans)', fontSize: '14px', margin: '24px 0 8px' }}>{dlg.who}</h3>
            <p style={{ fontSize: '14px', lineHeight: 1.8 }}>{ev.audience}</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', marginTop: '24px', paddingTop: '24px', borderTop: '1px solid var(--mbs-border)', fontSize: '13px', color: 'var(--mbs-secondary)' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}><Icon name="pin" size="15px" />{ev.location}</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}><Icon name="clock" size="15px" />{ev.time}</span>
              {ev.capacity && <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}><Icon name="users" size="15px" />{ev.capacity}</span>}
              {ev.access === 'members' && <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}><Icon name="users" size="15px" />{dlg.members}</span>}
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}><Icon name="star" size="15px" />{ev.price}</span>
            </div>
          </Modal>
        </div>
      )}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<Page />);
'''

PAGE = '''<!DOCTYPE html>
<html lang="__LANG__">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="__CSP__">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Isar Case Club, __TITLE__</title>
<link rel="icon" type="image/svg+xml" href="__ROOT__assets/favicon.svg">
<link rel="icon" type="image/png" href="__ROOT__assets/favicon.png">
<link rel="apple-touch-icon" href="__ROOT__assets/apple-touch-icon.png">
<meta name="theme-color" content="#FFFFFF">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Isar Case Club">
<meta property="og:title" content="Isar Case Club, __TITLE__">
<meta property="og:description" content="__DESCRIPTION__">
<meta property="og:url" content="https://isar-case-club.com/__PATH__">
<meta property="og:image" content="https://isar-case-club.com/assets/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Isar Case Club logo">
<meta name="twitter:card" content="summary_large_image">
<meta name="description" content="__DESCRIPTION__">__ROBOTS__
<!-- The design system's parts are linked one by one rather than through
     styles.css, whose @imports carry no version: a cached tokens file would
     otherwise outlive a rebuild that renames its variables. -->
<link rel="stylesheet" href="__ROOT__design-system/tokens/fonts.css?v=__STAMP__">
<link rel="stylesheet" href="__ROOT__design-system/tokens/colors.css?v=__STAMP__">
<link rel="stylesheet" href="__ROOT__design-system/tokens/typography.css?v=__STAMP__">
<link rel="stylesheet" href="__ROOT__design-system/tokens/spacing.css?v=__STAMP__">
<link rel="stylesheet" href="__ROOT__design-system/tokens/elevation.css?v=__STAMP__">
<link rel="stylesheet" href="__ROOT__design-system/tokens/motion.css?v=__STAMP__">
<link rel="stylesheet" href="__ROOT__design-system/base.css?v=__STAMP__">
<link rel="stylesheet" href="__ROOT__site.css?v=__STAMP__">
<style>__STYLE__</style>
<noscript><style>__NOSCRIPT_STYLE__</style></noscript>
</head>
<body>
<!-- Generated by build/build.py from screens/__SCREEN_FILE__, edit that file, not this one. -->
<div id="root">__STATIC__</div>
<noscript>
<footer class="mbs-noscript-footer">
<a href="/">Isar Case Club</a>
<a href="/impressum/"><span lang="de">Impressum</span> / <span lang="en">Imprint</span></a>
<a href="/datenschutz/"><span lang="de">Datenschutzerklärung</span> / <span lang="en">Privacy policy</span></a>
</footer>
</noscript>
<script src="__ROOT__vendor/react.production.min.js"></script>
<script src="__ROOT__vendor/react-dom.production.min.js"></script>
<script src="__ROOT__design-system/_ds_bundle.js?v=__STAMP__"></script>
<script src="__ROOT__screens/events.js?v=__STAMP__"></script>
<script src="__ROOT__screens/data.js?v=__STAMP__"></script>
<script src="__ROOT__site.js?v=__STAMP__"></script>
<script>
__CODE__
</script>
__ANALYTICS__
</body>
</html>
'''

# The two inline styles of every page. Their hashes go into the CSP.
STYLE = 'html,body{margin:0}body{background:var(--mbs-white)}#root{min-height:100vh}'
NOSCRIPT_STYLE = '#root{min-height:0}'

# Cloudflare Web Analytics: the script, and the origin it posts beacons to
# (https://cloudflareinsights.com/cdn-cgi/rum, per Cloudflare's Web Analytics docs).
BEACON = 'https://static.cloudflareinsights.com/beacon.min.js'
BEACON_ENDPOINT = 'https://cloudflareinsights.com'

# Origins the forms post to: the deployed Worker and a local one
# (window.MBS_API_ENDPOINT in screens/data.js).
FORM_ENDPOINTS = ('https://mbs-website.nicrporter.workers.dev', 'http://localhost:8787')


def csp_hash(text):
    return "'sha256-" + base64.b64encode(hashlib.sha256(text.encode('utf-8')).digest()).decode() + "'"


def csp(script, analytics=True):
    """The page's Content Security Policy.

    - Scripts: own files, this page's one inline script (by hash), the analytics
      script (left out with analytics=False, for LINK_PAGES). No
      'unsafe-inline', no 'unsafe-eval'.
    - Styles: own files and the two inline <style> blocks (by hash). React sets
      `style` props through the DOM (element.style), which CSP does not block,
      so no 'unsafe-inline' is needed. A style="..." attribute written into the
      HTML would be blocked, so the build writes none.
    - Fonts only as data: URIs (fonts/fonts.css), images from the site or data:.
    - frame-ancestors is not set: browsers ignore it in a <meta> tag.
    """
    return '; '.join([
        "default-src 'self'",
        f"script-src 'self' {csp_hash(script)}" + (f" {BEACON}" if analytics else ''),
        f"style-src 'self' {csp_hash(STYLE)} {csp_hash(NOSCRIPT_STYLE)}",
        'font-src data:',
        "img-src 'self' data:",
        'connect-src ' + ' '.join(FORM_ENDPOINTS + ((BEACON_ENDPOINT,) if analytics else ())),
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
    ])


# The 404 page runs no script and posts nothing, so its policy allows no script
# and no connections; only its one inline <style>, by hash.
NOT_FOUND_STYLE = 'html,body{margin:0}body{background:var(--mbs-white)}'


def csp_static():
    return '; '.join([
        "default-src 'self'",
        "script-src 'none'",
        f"style-src 'self' {csp_hash(NOT_FOUND_STYLE)}",
        'font-src data:',
        "img-src 'self' data:",
        "connect-src 'none'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
    ])


def compile_jsx(sources):
    """Compile {name: JSX source} to {name: plain JavaScript} in one Node run."""
    names = list(sources)
    payload = json.dumps([{'name': n, 'code': sources[n]} for n in names])
    try:
        result = subprocess.run(['node', str(ROOT / 'build' / 'compile_jsx.js')], input=payload,
                                capture_output=True, text=True, encoding='utf-8')
    except FileNotFoundError:
        sys.exit('Node is needed to compile the JSX (https://nodejs.org), nothing was built.')
    if result.returncode != 0:
        sys.exit('JSX could not be compiled, nothing was built:\n' + result.stderr.strip())
    return dict(zip(names, json.loads(result.stdout)))


ANALYTICS = '''<!-- Cloudflare Web Analytics — cookie-free, no visitor-level tracking (see
     datenschutz/ for the privacy-policy section). Second documented exception
     to "fetches nothing from the internet", see README. -->
<script type='module' src='__BEACON__' data-cf-beacon='{"token": "69fb53c2ba9b4f91b8a38ff6d32ffab5"}'></script>'''
NO_ANALYTICS = '<!-- No analytics on this page: it is opened from a personal link in an email. -->'


# The page GitHub Pages serves for any address that has no file. Static, no
# JavaScript, both languages on one page, because it is served at whatever
# path was asked for: every link and stylesheet here must be root-relative.
ERROR_PAGE = '404.html'

NOT_FOUND = """<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="__CSP__">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Isar Case Club, Seite nicht gefunden / Page not found</title>
<link rel="icon" type="image/png" href="/assets/favicon.png">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<link rel="stylesheet" href="/design-system/tokens/fonts.css?v=__STAMP__">
<link rel="stylesheet" href="/design-system/tokens/colors.css?v=__STAMP__">
<link rel="stylesheet" href="/design-system/tokens/typography.css?v=__STAMP__">
<link rel="stylesheet" href="/design-system/tokens/spacing.css?v=__STAMP__">
<link rel="stylesheet" href="/design-system/tokens/elevation.css?v=__STAMP__">
<link rel="stylesheet" href="/design-system/tokens/motion.css?v=__STAMP__">
<link rel="stylesheet" href="/design-system/base.css?v=__STAMP__">
<link rel="stylesheet" href="/site.css?v=__STAMP__">
<style>__STYLE__</style>
</head>
<body>
<!-- Generated by build/build.py (NOT_FOUND), edit that, not this file. -->
<main id="main" class="mbs-static-legal">
<p><a href="/"><img src="/assets/icc-logo.svg" alt="Isar Case Club" height="40"></a></p>
<h1>Seite nicht gefunden <span lang="en">/ Page not found</span></h1>
<p>Diese Seite gibt es nicht oder nicht mehr. <a href="/">Zur Startseite</a></p>
<p lang="en">This page does not exist or has moved. <a href="/">Go to the home page</a></p>
</main>
<footer class="mbs-noscript-footer">
<a href="/">Isar Case Club</a>
<a href="/impressum/">Impressum <span lang="en">/ Imprint</span></a>
<a href="/datenschutz/">Datenschutzerklärung <span lang="en">/ Privacy policy</span></a>
</footer>
</body>
</html>
"""

# Legal pages: output path -> (data.js constant with the body text, data.js
# constant with the subtitle, or None). The <h1> is the page title from PAGES.
# The text is German for every visitor, so these pages are lang="de".
LEGAL_PAGES = {
    'impressum/index.html':   ('MBS_LEGAL_IMPRESSUM', 'MBS_LEGAL_IMPRESSUM_SUBTITLE'),
    'datenschutz/index.html': ('MBS_LEGAL_DATENSCHUTZ', None),
}

# Same pattern as LEGAL_LINK in screens/ImpressumScreen.jsx and DatenschutzScreen.jsx.
LEGAL_LINK = re.compile(r'(https?://[A-Za-z0-9](?:[^\s<>"]*[^\s<>".,;:!?)])?'
                        r'|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})')


def js_constant(source, name):
    """Return the text of `const NAME = `...`;` from screens/data.js, or stop the build.

    Read with a pattern rather than by running the file, so the build never
    executes data.js. A backslash or ${ would mean the JS value differs
    from the raw text, so either one stops the build too.
    """
    found = re.findall(r'^const ' + re.escape(name) + r' = `([^`]*)`;$', source, re.M)
    if len(found) != 1:
        sys.exit(f'screens/data.js: could not find exactly one `const {name} = `...`;`, nothing was built.')
    text = found[0]
    if '\\' in text or '${' in text:
        sys.exit(f'screens/data.js: {name} contains a backslash or ${{...}}, which the build cannot copy as-is.')
    if not text.strip():
        sys.exit(f'screens/data.js: {name} is empty, nothing was built.')
    return text


def legal_links(line):
    """One line of legal text as escaped HTML, e-mail addresses and URLs as links."""
    out = []
    for i, part in enumerate(LEGAL_LINK.split(line)):
        if i % 2:
            href = part if re.match(r'https?:', part) else 'mailto:' + part
            out.append(f'<a href="{html.escape(href)}">{html.escape(part)}</a>')
        else:
            out.append(html.escape(part))
    return ''.join(out)


def legal_inline(text):
    """Python twin of legalInline() in the legal screens: `[...]` runs (nested
    brackets included) become .mbs-ph spans, line breaks become <br>."""
    out, i = [], 0
    while i < len(text):
        if text[i] == '[':
            depth, j = 1, i + 1
            while j < len(text) and depth > 0:
                depth += {'[': 1, ']': -1}.get(text[j], 0)
                j += 1
            out.append(f'<span class="mbs-ph">{html.escape(text[i:j])}</span>')
        else:
            j = text.find('[', i)
            j = len(text) if j == -1 else j
            out.append('<br>\n'.join(legal_links(line) for line in text[i:j].split('\n')))
        i = j
    return ''.join(out)


def legal_html(title, subtitle, text):
    """Static HTML for one legal page, same block rules as LegalBody():
    `## ` is a heading, `### ` a subheading, anything else a paragraph.

    It sits inside #root. With JavaScript, React's first render replaces
    everything in #root, so visitors never see two copies. Without it, this is
    the page.
    """
    parts = [f'<h1>{html.escape(title)}</h1>']
    if subtitle:
        parts.append(f'<p class="mbs-static-legal-sub">{html.escape(subtitle.strip())}</p>')
    blocks = re.split(r'\n\n+', text.strip())
    # Same rule as LegalBody(): a text with no `## ` block (the Impressum)
    # would jump from h1 to h3, so its `### ` blocks become h2, styled as a
    # subheading.
    has_h2 = any(block.startswith('## ') for block in blocks)
    for block in blocks:
        if block.startswith('## '):
            parts.append(f'<h2>{html.escape(block[3:])}</h2>')
        elif block.startswith('### '):
            if has_h2:
                parts.append(f'<h3>{html.escape(block[4:])}</h3>')
            else:
                parts.append(f'<h2 class="mbs-static-legal-sub-h">{html.escape(block[4:])}</h2>')
        else:
            parts.append(f'<p>{legal_inline(block)}</p>')
    return '\n<main id="main" class="mbs-static-legal" lang="de">\n' + '\n'.join(parts) + '\n</main>\n'


def read_source(path):
    source = path.read_text(encoding='utf-8')
    if '</script' in source.lower():
        sys.exit(f'{path.name} contains a literal </script — it cannot be inlined as-is.')
    return source.rstrip()


def stamp():
    """Fingerprint the shared assets so a rebuild busts the browser cache.

    Without this the pages are re-fetched but styles.css, site.css, data.js and
    the bundle are served from cache — the page then runs new markup against old
    data, which is worse than no reload at all.
    """
    h = hashlib.sha256()
    for rel in ('design-system/styles.css', 'design-system/base.css', 'site.css',
                'site.js', 'screens/events.js', 'screens/data.js', 'design-system/_ds_bundle.js'):
        f = ROOT / rel
        if f.exists():
            h.update(f.read_bytes())
    for f in sorted((ROOT / 'design-system' / 'tokens').glob('*.css')):
        h.update(f.read_bytes())
    return h.hexdigest()[:10]


EVENT_TEXT = ('tag', 'title', 'teaser', 'about', 'expect', 'audience')
# Optional custom texts for the confirmed/declined emails. Only the Worker needs them.
EVENT_NOTES = ('confirmNote', 'declineNote')
EVENT_KEYS = {'id', 'iso', 'time', 'location', 'address', 'capacity', 'access', 'registration', 'en', 'de'}
# Optional extras for the event page (/register/?for=<id>). Each is either in
# both languages or in neither. [Brackets] show as a fill-in placeholder.
EVENT_EXTRAS = ('subtitle', 'topics', 'plus', 'schedule', 'speaker', 'details', 'venueNote', 'faq')


def extra_problem(field, value):
    """What's wrong with one optional event-page field, or None."""
    def text(v):
        return isinstance(v, str) and v.strip()

    def pairs(v):
        return isinstance(v, list) and v and all(
            isinstance(p, list) and len(p) == 2 and all(text(x) for x in p) for p in v)

    if field in ('subtitle', 'plus', 'venueNote'):
        return None if text(value) else 'must be a text'
    if field == 'topics':
        return None if isinstance(value, list) and value and all(text(t) for t in value) \
            else 'must be a list of texts: ["…", "…"]'
    if field == 'schedule':
        return None if pairs(value) and all(re.fullmatch(r'(?:[01]\d|2[0-3]):[0-5]\d', p[0]) for p in value) \
            else 'must be a list like [["18:45", "Doors open"], ["19:00", "…"]]'
    if field == 'details':
        return None if pairs(value) else 'must be a list like [["Language", "German"], ["Cost", "Free"]]'
    if field == 'speaker':
        return None if isinstance(value, dict) and text(value.get('name')) \
            and set(value) <= {'name', 'role', 'bio'} and all(text(v) for v in value.values()) \
            else 'must look like {"name": "…", "role": "…", "bio": "…"} (role and bio optional)'
    if field == 'faq':
        return None if isinstance(value, list) and value and all(
            isinstance(f, dict) and set(f) == {'q', 'a'} and text(f['q']) and text(f['a']) for f in value) \
            else 'must be a list like [{"q": "…", "a": "…"}]'
    return 'unknown field'


def load_events():
    """Read and check events.json. Any mistake stops the build with a clear message."""
    try:
        events = json.loads((ROOT / 'events.json').read_text(encoding='utf-8'))
    except json.JSONDecodeError as e:
        sys.exit(f'events.json, line {e.lineno}: {e.msg}')
    if not isinstance(events, list) or not all(isinstance(e, dict) for e in events):
        sys.exit('events.json must be a list of events: [ { ... }, { ... } ]')

    errors, seen = [], set()
    for n, ev in enumerate(events, 1):
        eid = ev.get('id')
        name = f'event {n} ({eid})'

        def check(ok, message):
            if not ok:
                errors.append(f'{name}: {message}')

        check(isinstance(eid, str) and re.fullmatch(r'[a-z0-9-]{1,60}', eid),
              'id may only use lowercase letters, digits and hyphens (60 at most)')
        check(str(eid) not in seen, 'this id is already used')
        seen.add(str(eid))
        unknown = sorted(set(ev) - EVENT_KEYS)
        check(not unknown, f'unknown field(s): {", ".join(unknown)}')

        iso = ev.get('iso')
        try:
            valid_date = bool(re.fullmatch(r'\d{4}-\d{2}-\d{2}', iso)) and bool(datetime.date.fromisoformat(iso))
        except (TypeError, ValueError):
            valid_date = False
        check(valid_date, 'iso must be a real date like 2027-01-20')
        check(ev.get('access') in ('all', 'members'), 'access must be "all" or "members"')
        check(ev.get('registration') in ('open', 'full', 'closed'),
              'registration must be "open", "full" or "closed"')
        capacity = ev.get('capacity')
        check(capacity is None or (type(capacity) is int and capacity > 0),
              'capacity must be a whole number above 0, or left out')

        # These go into emails, where < > { } could break the layout or the
        # template placeholders, and line breaks would break the subject.
        def check_mail_text(value, field, limit=200):
            check(isinstance(value, str) and value.strip() and len(value) <= limit
                  and not re.search(r'[<>{}\r\n]', value),
                  f'{field} must be filled in, at most {limit} characters, without < > {{ }} or line breaks')

        # The calendar file needs exact start and end times (same day).
        times = re.fullmatch(r'((?:[01]\d|2[0-3]):[0-5]\d)–((?:[01]\d|2[0-3]):[0-5]\d)', str(ev.get('time')))
        check(times and times.group(1) < times.group(2),
              'time must look like 18:30–21:00 (with the long dash –), and end after it starts')
        check_mail_text(ev.get('location'), 'location')
        if 'address' in ev:
            check_mail_text(ev.get('address'), 'address')
        for lang in ('en', 'de'):
            text = ev.get(lang)
            if not isinstance(text, dict):
                check(False, f'{lang} is missing')
                continue
            extra = sorted(set(text) - set(EVENT_TEXT) - set(EVENT_NOTES) - set(EVENT_EXTRAS))
            check(not extra, f'unknown field(s) in {lang}: {", ".join(extra)}')
            check_mail_text(text.get('title'), f'{lang}.title')
            for field in EVENT_TEXT:
                if field != 'title':
                    check(isinstance(text.get(field), str) and text[field].strip(),
                          f'{lang}.{field} is missing')
            for field in EVENT_NOTES:
                if field in text:
                    check_mail_text(text[field], f'{lang}.{field}', limit=600)
            for field in EVENT_EXTRAS:
                if field in text:
                    problem = extra_problem(field, text[field])
                    check(not problem, f'{lang}.{field} {problem}')
        if isinstance(ev.get('en'), dict) and isinstance(ev.get('de'), dict):
            for field in EVENT_NOTES + EVENT_EXTRAS:
                check((field in ev['en']) == (field in ev['de']),
                      f'{field} must be in both languages, or in neither')

    if errors:
        sys.exit('events.json has mistakes, nothing was built:\n  - ' + '\n  - '.join(errors))
    return events


def write_events(events):
    note = '// Generated by build/build.py from events.json, edit that file, not this one.\n'
    public = [{k: ({f: t for f, t in v.items() if f not in EVENT_NOTES} if k in ('en', 'de') else v)
               for k, v in ev.items()} for ev in events]
    dump = lambda data: json.dumps(data, ensure_ascii=False, indent=2)
    (ROOT / 'screens' / 'events.js').write_text(f'{note}window.MBS_EVENT_LIST = {dump(public)};\n', encoding='utf-8')
    (ROOT / 'worker' / 'src' / 'events.js').write_text(f'{note}export default {dump(events)};\n', encoding='utf-8')


def build():
    write_events(load_events())
    data = (SCREENS / 'data.js').read_text(encoding='utf-8')
    version = stamp()
    missing = (set(LEGAL_PAGES) | LINK_PAGES) - {p[0] for p in PAGES}
    if missing:
        sys.exit(f'LEGAL_PAGES or LINK_PAGES name pages that are not in PAGES: {", ".join(sorted(missing))}')
    sources = {PATCHES.name: read_source(PATCHES)}
    for filename, active, component, title, element in PAGES:
        sources[component + '.jsx'] = read_source(SCREENS / (component + '.jsx'))
        sources['shell:' + filename] = SHELL.replace('__ACTIVE__', active).replace('__SCREEN__', element).strip()
    js = compile_jsx(sources)
    for filename, active, component, title, element in PAGES:
        code = '\n'.join([js[PATCHES.name], js[component + '.jsx'], js['shell:' + filename]])
        if '</script' in code.lower() or '<!--' in code:
            sys.exit(f'{filename}: the compiled script contains </script or <!--, it cannot be inlined as-is.')
        # The browser hashes the script's text exactly as it sits between the tags.
        script = '\n' + code + '\n'
        root = '../' * filename.count('/')
        static, lang = '', 'en'
        if filename in LEGAL_PAGES:
            body, sub = LEGAL_PAGES[filename]
            static = legal_html(title, sub and js_constant(data, sub), js_constant(data, body))
            lang = 'de'
        link_page = filename in LINK_PAGES
        if link_page:
            static = LINK_PAGE_NOSCRIPT
        # __STATIC__ and the script are filled last, so neither can be mistaken for a placeholder.
        page = (PAGE.replace('__STAMP__', version)
                    .replace('__ROBOTS__', LINK_PAGE_ROBOTS if link_page else '')
                    .replace('__ANALYTICS__', NO_ANALYTICS if link_page else ANALYTICS)
                    .replace('__ROOT__', root)
                    .replace('__CSP__', csp(script, analytics=not link_page))
                    .replace('__STYLE__', STYLE)
                    .replace('__NOSCRIPT_STYLE__', NOSCRIPT_STYLE)
                    .replace('__BEACON__', BEACON)
                    .replace('__LANG__', lang)
                    .replace('__TITLE__', title)
                    .replace('__DESCRIPTION__', DESCRIPTION)
                    .replace('__PATH__', filename[:-len('index.html')])
                    .replace('__SCREEN_FILE__', component + '.jsx')
                    .replace('__STATIC__', static)
                    .replace('<script>\n__CODE__\n</script>', '<script>' + script + '</script>'))
        out = ROOT / filename
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(page, encoding='utf-8')
        print(f'{filename:<34} {component:<17} {len(page):>7} bytes')
    page = (NOT_FOUND.replace('__STAMP__', version)
                     .replace('__CSP__', csp_static())
                     .replace('__STYLE__', NOT_FOUND_STYLE))
    (ROOT / ERROR_PAGE).write_text(page, encoding='utf-8')
    print(f'{ERROR_PAGE:<34} {"(static)":<17} {len(page):>7} bytes')


if __name__ == '__main__':
    build()
