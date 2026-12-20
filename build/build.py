#!/usr/bin/env python3
"""Generate the Isar Case Club website pages.

Each page is one HTML file that inlines the shared patch layer, exactly one screen
from ../screens, and a small shell (header, footer, event dialog). The sources are
inlined rather than loaded with <script type="text/babel" src="..."> for two reasons:

  * Babel fetches `src` over XHR, which file:// forbids — inlining keeps the site
    openable by double-click, with no server at all.
  * The patch layer, the screen and the shell share one lexical scope on purpose:
    every screen destructures the same design-system names, so they cannot live in
    separate <script> blocks without colliding.

Run after changing anything in ../screens:  python3 build/build.py
"""

import datetime
import hashlib
import json
import pathlib
import re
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
]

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
      <SiteHeader links={C.nav} active={ACTIVE} logoSrc="/assets/icc-logo.svg" logoShortSrc="/assets/icc-logo-short.svg"
        applyLabel={C.ui.join} lang={lang} setLang={setLang} ui={C.ui} />
      <main id="main">
        __SCREEN__
      </main>
      <SiteFooter logoSrc="/assets/icc-logo.svg" logoAlt="Isar Case Club" descriptor={C.brand.footerDescriptor} columns={C.ui.footerCols} social={C.ui.social}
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
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Isar Case Club, __TITLE__</title>
<link rel="icon" type="image/svg+xml" href="/assets/favicon.svg">
<link rel="icon" type="image/png" href="/assets/favicon.png">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<meta name="theme-color" content="#FFFFFF">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Isar Case Club">
<meta property="og:title" content="Isar Case Club, __TITLE__">
<meta property="og:description" content="__DESCRIPTION__">
<meta property="og:url" content="https://munich-business-society.com/__PATH__">
<meta property="og:image" content="https://munich-business-society.com/assets/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Isar Case Club logo">
<meta name="twitter:card" content="summary_large_image">
<meta name="description" content="__DESCRIPTION__">
<!-- The design system's parts are linked one by one rather than through
     styles.css, whose @imports carry no version: a cached tokens file would
     otherwise outlive a rebuild that renames its variables. -->
<link rel="stylesheet" href="/design-system/tokens/fonts.css?v=__STAMP__">
<link rel="stylesheet" href="/design-system/tokens/colors.css?v=__STAMP__">
<link rel="stylesheet" href="/design-system/tokens/typography.css?v=__STAMP__">
<link rel="stylesheet" href="/design-system/tokens/spacing.css?v=__STAMP__">
<link rel="stylesheet" href="/design-system/tokens/elevation.css?v=__STAMP__">
<link rel="stylesheet" href="/design-system/tokens/motion.css?v=__STAMP__">
<link rel="stylesheet" href="/design-system/base.css?v=__STAMP__">
<link rel="stylesheet" href="/site.css?v=__STAMP__">
<style>html,body{margin:0}body{background:var(--mbs-white)}#root{min-height:100vh}</style>
</head>
<body>
<!-- Generated by build/build.py from screens/__SCREEN_FILE__, edit that file, not this one. -->
<div id="root"></div>
<script src="/vendor/react.development.js"></script>
<script src="/vendor/react-dom.development.js"></script>
<script src="/vendor/babel.min.js"></script>
<script src="/design-system/_ds_bundle.js?v=__STAMP__"></script>
<script src="/screens/events.js?v=__STAMP__"></script>
<script src="/screens/data.js?v=__STAMP__"></script>
<script src="/site.js?v=__STAMP__"></script>
<script type="text/babel" data-presets="react">
__PATCHES__
__SOURCE__
__SHELL__
</script>
<!-- Cloudflare Web Analytics — cookie-free, no visitor-level tracking (see
     datenschutz/ for the privacy-policy section). Second documented exception
     to "fetches nothing from the internet", see README. -->
<script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "69fb53c2ba9b4f91b8a38ff6d32ffab5"}'></script>
</body>
</html>
'''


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
    patches = read_source(PATCHES)
    version = stamp()
    for filename, active, component, title, element in PAGES:
        source = read_source(SCREENS / (component + '.jsx'))
        shell = SHELL.replace('__ACTIVE__', active).replace('__SCREEN__', element)
        html = (PAGE.replace('__STAMP__', version)
                    .replace('__TITLE__', title)
                    .replace('__DESCRIPTION__', DESCRIPTION)
                    .replace('__PATH__', filename[:-len('index.html')])
                    .replace('__SCREEN_FILE__', component + '.jsx')
                    .replace('__PATCHES__', patches)
                    .replace('__SOURCE__', source)
                    .replace('__SHELL__', shell.strip()))
        out = ROOT / filename
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(html, encoding='utf-8')
        print(f'{filename:<20} {component:<17} {len(html):>7} bytes')


if __name__ == '__main__':
    build()
