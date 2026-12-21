/* ICC site patches — loaded ahead of every screen, patches the design system in place.
 *
 * The vendored bundle in design-system/_ds_bundle.js is generated output and gets
 * overwritten wholesale by a design-system refresh. Rather than edit it, this file
 * replaces the handful of components that needed fixing on the shared namespace.
 * The screens destructure from that namespace after this block runs, so they pick
 * up the patched versions without knowing anything changed.
 *
 * What is patched and why:
 *   Icon        the set is extended; the screens used emoji for glyphs it lacked
 *   SiteHeader  nav was <a onClick> with no href — unreachable by keyboard; no mobile nav
 *   SiteFooter  social and legal links were all href="#"
 *   PageHeader  fixed 300px height, subtitle at 3.5:1
 *   Modal       no dialog role, no focus trap, unnamed close button
 *   Field       <label> had no htmlFor and did not wrap its control
 *   DataTable   no scroll container, so it squeezed below ~520px
 */

(() => {

const DS = window.MBSDesignSystem_f206f7;
const R = window.MBS_ROUTES;

/* React 18 has useId; the counter is a unique-per-instance fallback so ids never
   collide if this ever runs against an older React. */
let __uid = 0;
const useUid = () => (React.useId ? React.useId() : React.useRef('mbs-' + (++__uid)).current);

/* ── Icon ───────────────────────────────────────────────────────────────────
   The design system ships twelve 1.75px line glyphs with rounded joins. The
   screens needed eleven more and reached for emoji instead. These are drawn to
   the same construction: 24×24 box, single compound path, no fill. */

const EXTRA_ICON_PATHS = {
  /* content glyphs, replacing the emoji in screens/data.js */
  mic: 'M12 2.5a2.75 2.75 0 0 1 2.75 2.75v6a2.75 2.75 0 0 1-5.5 0v-6A2.75 2.75 0 0 1 12 2.5M18 10.5v.75a6 6 0 0 1-12 0v-.75M12 17.25V21.5M8.5 21.5h7',
  bolt: 'M13.5 2.5 5 13.5h5.5L10 21.5l8.5-11H13z',
  trophy: 'M7.5 3.5h9v5.25a4.5 4.5 0 0 1-9 0zM7.5 5.5h-3v.75a3 3 0 0 0 3 3M16.5 5.5h3v.75a3 3 0 0 1-3 3M12 13.25v4.25M8.5 21.5h7l-1-4h-5z',
  target: 'M12 2.5a9.5 9.5 0 1 1 0 19 9.5 9.5 0 0 1 0-19M12 7.25a4.75 4.75 0 1 1 0 9.5 4.75 4.75 0 0 1 0-9.5M12 11.5a.5.5 0 1 1 0 1 .5.5 0 0 1 0-1',
  bulb: 'M9 18.5h6M10 21.5h4M12 2.5a6.75 6.75 0 0 1 3.75 12.37v2.13h-7.5v-2.13A6.75 6.75 0 0 1 12 2.5',
  scale: 'M12 3.5v17M7 6.5h10M6 20.5h12M6 6.5 3 13h6zM18 6.5 15 13h6zM3 13a3 3 0 0 0 6 0M15 13a3 3 0 0 0 6 0',
  rocket: 'M12 2.5c3 2.25 4.75 5.75 4.75 9.5L14 15h-4l-2.75-3c0-3.75 1.75-7.25 4.75-9.5M9.5 15l-2 4.5 3.25-1.5M14.5 15l2 4.5-3.25-1.5M12 8a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3',

  /* interface glyphs */
  menu: 'M4 7h16M4 12h16M4 17h16',
  close: 'M6 6l12 12M18 6 6 18',
  chevronDown: 'M6 9.5l6 6 6-6',
  chevronLeft: 'M15 5.5l-6.5 6.5 6.5 6.5',
  chevronRight: 'M9 5.5l6.5 6.5-6.5 6.5',
  linkedin: 'M4.5 3.5h15a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1M8 10.5v6M8 7.6v.02M12 16.5v-6M12 13a2.5 2.5 0 0 1 5 0v3.5',
  instagram: 'M7.5 3.5h9a4 4 0 0 1 4 4v9a4 4 0 0 1-4 4h-9a4 4 0 0 1-4-4v-9a4 4 0 0 1 4-4M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8M17.2 6.8v.02'
};

function Icon({ name, size = '1.15em', strokeWidth = 1.75, style, ...rest }) {
  const d = EXTRA_ICON_PATHS[name] || (DS.ICON_PATHS && DS.ICON_PATHS[name]);
  if (!d) return null;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
      strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"
      style={{ display: 'inline-block', verticalAlign: '-.15em', flexShrink: 0, ...style }} {...rest}>
      <path d={d} />
    </svg>
  );
}

/* ── Section ────────────────────────────────────────────────────────────────
   The band + centred column wrapper that every screen had its own identical
   copy of. Hoisted here once, and driven by classes so padding and gutters can
   follow the breakpoints. */

function Section({ children, tone, className = '', style, id }) {
  const band = tone === 'alt' ? ' mbs-sec--alt' : tone === 'navy' ? ' mbs-sec--navy' : '';
  return (
    <div id={id} className={'mbs-sec' + band + (className ? ' ' + className : '')} style={style}
      {...(tone === 'navy' ? { 'data-on-navy': '' } : {})}>
      <div className="mbs-sec-inner">{children}</div>
    </div>
  );
}

/* ── SiteHeader ─────────────────────────────────────────────────────────────
   Every nav item is a real anchor with a real href, so the whole navigation is
   keyboard reachable, middle-clickable and openable in a new tab. Below 900px
   the row collapses into a drawer. */

/* The DE/EN switch. A two-button segmented control — real buttons, so it is
   keyboard operable and announced; the active language is pressed. Setting the
   language re-renders the whole app in place, so the switch is instant. */
function LangSwitch({ lang, setLang, ui }) {
  const langs = [{ code: 'en', label: 'EN' }, { code: 'de', label: 'DE' }];
  return (
    <div className="mbs-lang" role="group" aria-label={(ui && ui.langLabel) || 'Language'}>
      {langs.map(l => (
        <button key={l.code} type="button"
          className={'mbs-lang-btn' + (lang === l.code ? ' is-active' : '')}
          aria-pressed={lang === l.code} onClick={() => setLang(l.code)}>{l.label}</button>
      ))}
    </div>
  );
}

function SiteHeader({ links = [], active, logoSrc, logoShortSrc, applyLabel = 'Join ICC', lang = 'en', setLang, ui = {}, style }) {
  const [open, setOpen] = React.useState(false);
  const toggleRef = React.useRef(null);
  const href = id => (R && R[id]) || '#';
  const setL = setLang || function () {};

  React.useEffect(() => {
    if (!open) return;
    const onKey = e => {
      if (e.key === 'Escape') { setOpen(false); toggleRef.current && toggleRef.current.focus(); }
    };
    /* Tabbing past the last menu item moves focus into the page below the
       open drawer; close it so the drawer never covers the focused element. */
    const onFocus = e => {
      const nav = toggleRef.current && toggleRef.current.closest('.mbs-nav');
      if (nav && !nav.contains(e.target)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('focusin', onFocus);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('focusin', onFocus); };
  }, [open]);

  return (
    <nav className="mbs-nav" style={style} aria-label={ui.home ? undefined : 'Main navigation'}>
      <a className="mbs-nav-brand" href={href('home')} aria-label={ui.home || 'Isar Case Club, home'}>
        {/* Main logo (ICC | ISAR CASE CLUB); the short ICC mark where the bar is narrow. */}
        <picture>
          {logoShortSrc && <source media="(max-width: 600px)" srcSet={logoShortSrc} width="232" height="100" />}
          <img src={logoSrc} alt="" width="270" height="100" />
        </picture>
      </a>

      <div className="mbs-nav-right">
        <div className="mbs-nav-links">
          {links.map(l => (
            <a key={l.id} className={'mbs-navlink' + (active === l.id ? ' is-active' : '')}
              href={href(l.id)} aria-current={active === l.id ? 'page' : undefined}>{l.label}</a>
          ))}
          <a className="mbs-nav-cta" href={href('join')}>{applyLabel}</a>
        </div>

        <LangSwitch lang={lang} setLang={setL} ui={ui} />

        <button ref={toggleRef} type="button" className="mbs-nav-toggle" aria-expanded={open}
          aria-controls="mbs-drawer" onClick={() => setOpen(v => !v)}>
          <Icon name={open ? 'close' : 'menu'} size="22px" />
          <span className="mbs-sr">{open ? (ui.menuClose || 'Close menu') : (ui.menuOpen || 'Open menu')}</span>
        </button>
      </div>

      <div id="mbs-drawer" className={'mbs-drawer' + (open ? ' is-open' : '')} hidden={!open}>
        {links.map(l => (
          <a key={l.id} className={'mbs-drawer-link' + (active === l.id ? ' is-active' : '')}
            href={href(l.id)} aria-current={active === l.id ? 'page' : undefined}>{l.label}</a>
        ))}
        <a className="mbs-nav-cta mbs-drawer-cta" href={href('join')}>{applyLabel}</a>
      </div>
    </nav>
  );
}

/* ── SiteFooter ─────────────────────────────────────────────────────────────
   The deck's four-column footer plus a newsletter block. Social tiles carry
   real icons and real destinations; anything without one yet renders as plain
   text marked "in preparation" rather than a link that goes nowhere. */

function SocialTile({ item }) {
  const [over, setOver] = React.useState(false);
  const tile = {
    width: '40px', height: '40px', borderRadius: 'var(--mbs-r-sm)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: over ? 'var(--mbs-accent-tile)' : 'var(--mbs-on-dark-fill-hi)',
    border: '1px solid ' + (over ? 'var(--mbs-accent-tile-border)' : 'var(--mbs-on-dark-border)'),
    color: over ? 'var(--mbs-accent-on-dark)' : 'var(--mbs-on-dark-50)',
    textDecoration: 'none', transition: 'all var(--mbs-dur) var(--mbs-ease)'
  };
  if (!item.href) {
    return (
      <span style={{ ...tile, opacity: .55, cursor: 'default' }} title={item.label + ', in preparation'}>
        <Icon name={item.icon} size="18px" />
        <span className="mbs-sr">{item.label}, in preparation</span>
      </span>
    );
  }
  return (
    <a href={item.href} title={item.label} style={tile}
      onMouseEnter={() => setOver(true)} onMouseLeave={() => setOver(false)}
      {...(/^https?:/.test(item.href) ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
      <Icon name={item.icon} size="18px" />
      <span className="mbs-sr">{item.label}</span>
    </a>
  );
}

/* Newsletter — posts to window.MBS_API_ENDPOINT (formType: 'newsletter'),
   see screens/data.js and worker/README.md. Double opt-in: the Worker only
   emails a confirmation link to the address; it reaches the Sheet once its
   owner clicks "Confirm" on /newsletter/ (screens/NewsletterScreen.jsx). The
   signup names the consent text version the visitor saw. Composing and
   sending the newsletter itself is a separate, not-yet-built step. */
function Newsletter({ nl = {} }) {
  const [done, setDone] = React.useState(false);
  const [error, setError] = React.useState(null);
  const [consentError, setConsentError] = React.useState(null);
  const [submitting, setSubmitting] = React.useState(false);
  const doneRef = React.useRef(null);
  const formRef = React.useRef(null);
  const renderedAtRef = React.useRef(Date.now());
  const id = useUid();
  const hpId = useUid();
  const consentId = useUid();
  const nameId = useUid();

  React.useEffect(() => { if (done && doneRef.current) doneRef.current.focus(); }, [done]);

  const onSubmit = e => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const email = String(data.get('news_email') || '').trim();
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
    const consentOk = !!data.get('news_consent');
    setError(emailOk ? null : (nl.err || 'Please enter a valid email address.'));
    setConsentError(consentOk ? null : (nl.errConsent || 'Please agree to the privacy policy.'));
    if (!emailOk || !consentOk) {
      /* Focus the first invalid field, so a keyboard or screen reader user
         lands on the control the error belongs to. */
      const el = formRef.current && formRef.current.elements[emailOk ? 'news_consent' : 'news_email'];
      if (el) el.focus();
      return;
    }
    setSubmitting(true);
    data.set('mbs_rendered_at', String(renderedAtRef.current));
    data.set('news_consent_version', window.MBS_NEWSLETTER_CONSENT_VERSION);
    window.MBS_SUBMIT_FORM(data, 'newsletter').then(result => {
      setSubmitting(false);
      if (result.ok) setDone(true);
      else setError((result.error === 'rate_limited' && nl.rateLimited)
        || (result.error === 'daily_limit' && nl.dailyLimit)
        || (result.error === 'consent_version' && nl.outdated)
        || nl.sendError || 'Something went wrong. Please try again.');
    });
  };

  return (
    <div className="mbs-footer-news" id="newsletter">
      <div>
        <h2 style={{ fontFamily: 'var(--mbs-font-serif)', fontSize: '18px', fontWeight: 600, color: 'var(--mbs-white)', margin: '0 0 6px' }}>{nl.h}</h2>
        <p style={{ fontSize: '13px', color: 'var(--mbs-on-dark-50)', lineHeight: 1.6, margin: 0, maxWidth: '420px' }}>{nl.body}</p>
      </div>
      {done ? (
        <p ref={doneRef} tabIndex={-1} role="status" className="mbs-status" style={{ fontSize: '13px', color: 'var(--mbs-accent-on-dark)', margin: 0, alignSelf: 'center' }}>{nl.done}</p>
      ) : (
        <form ref={formRef} onSubmit={onSubmit} noValidate className="mbs-news-form">
          {/* Optional name, stored with the confirmed signup (worker/src/newsletter.js). */}
          <label htmlFor={nameId} className="mbs-sr">{nl.srName}</label>
          <input id={nameId} name="news_name" type="text" maxLength={100} autoComplete="name" placeholder={nl.namePlaceholder}
            className="mbs-news-input mbs-news-name" />
          <label htmlFor={id} className="mbs-sr">{nl.srEmail}</label>
          <input id={id} name="news_email" type="email" maxLength={254} inputMode="email" autoComplete="email" placeholder={nl.placeholder}
            aria-invalid={error ? 'true' : undefined} aria-describedby={error ? id + '-err' : undefined}
            className="mbs-news-input" />
          {/* Honeypot — see worker/src/lib/spam.js. */}
          <div aria-hidden="true" style={{ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0,0,0,0)' }}>
            <label htmlFor={hpId}>Leave this field empty</label>
            <input id={hpId} type="text" name="mbs_hp_field" tabIndex={-1} autoComplete="off" />
          </div>
          {error && <span id={id + '-err'} role="alert" className="mbs-news-err">{error}</span>}
          {/* Consent — required, mirrored in worker/src/lib/validate.js.
              DOM order is email → consent → button, so tab order and screen
              readers match the mobile stack; on desktop site.css lifts the
              button into the email row with grid placement. */}
          <Checkbox id={consentId} name="news_consent" value="yes"
            onChange={() => setConsentError(null)}
            aria-invalid={consentError ? 'true' : undefined}
            aria-describedby={consentError ? consentId + '-err' : undefined}
            style={{ flexBasis: '100%', alignItems: 'flex-start', fontSize: '12px', lineHeight: 1.5, color: 'var(--mbs-on-dark-50)' }}
            label={<span>{nl.consent}<a href={R.datenschutz} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', textDecoration: 'underline' }}>{nl.consentLink}</a>{nl.consentEnd}</span>} />
          {consentError && <span id={consentId + '-err'} role="alert" className="mbs-news-err">{consentError}</span>}
          <button type="submit" className="mbs-nav-cta mbs-news-btn" disabled={submitting}>{submitting ? (nl.sending || nl.btn) : nl.btn}</button>
        </form>
      )}
    </div>
  );
}

function FooterCol({ col, inPrep = 'in preparation' }) {
  const href = it => it.href || (it.to && R && R[it.to]) || null;
  return (
    <div>
      <div className="mbs-label mbs-label-light" style={{ marginBottom: '14px' }}>{col.title}</div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {col.items.map(it => {
          const h = href(it);
          return (
            <li key={it.label}>
              {h ? (
                <a href={h} style={{ fontSize: '13px', color: 'var(--mbs-on-dark-50)', textDecoration: 'none' }}
                  {...(/^https?:/.test(h) ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{it.label}</a>
              ) : (
                <span title={it.label + ', ' + inPrep} style={{ fontSize: '13px', color: 'var(--mbs-on-dark-35)', cursor: 'default' }}>
                  {it.label} <span style={{ fontSize: '10px' }}>({inPrep})</span>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SiteFooter({
  logoSrc, logoAlt = '', descriptor = '', columns = [], social = [], newsletter = {}, inPrep = 'in preparation',
  copyright = '© 2026 ICC', tagline = 'The case club for every Munich university.', style
}) {
  return (
    <footer data-on-navy="" style={{ background: 'var(--mbs-primary)', borderTop: '1px solid var(--mbs-on-dark-border)', ...style }}>
      <div className="mbs-footer-inner">
        <div className="mbs-footer-top">
          <div>
            {logoSrc && <img src={logoSrc} alt={logoAlt} width="151" height="56"
              style={{ display: 'block', height: '56px', width: 'auto', marginBottom: '16px' }} />}
            <p style={{ fontSize: '12px', color: 'var(--mbs-on-dark-35)', lineHeight: 1.6, maxWidth: '320px', margin: 0 }}>{descriptor}</p>
          </div>
          <div style={{ display: 'flex', gap: '12px' }}>
            {social.map(s => <SocialTile key={s.label} item={s} />)}
          </div>
        </div>

        {columns.length > 0 && (
          <div className="mbs-footer-cols">
            {columns.map(c => <FooterCol key={c.title} col={c} inPrep={inPrep} />)}
          </div>
        )}

        <Newsletter nl={newsletter} />

        <div style={{ height: '1px', background: 'var(--mbs-on-dark-border)', margin: '32px 0 24px' }} />

        <div className="mbs-footer-bottom">
          <span style={{ fontSize: '11px', color: 'var(--mbs-on-dark-25)' }}>{copyright}</span>
          <span style={{ fontSize: '11px', color: 'var(--mbs-accent-on-dark)', letterSpacing: '.3px' }}>{tagline}</span>
        </div>
      </div>
    </footer>
  );
}

/* ── PageHeader ─────────────────────────────────────────────────────────────
   Height becomes a minimum so long German titles can grow into it instead of
   overflowing, and the subtitle clears 4.5:1. */

function PageHeader({ title, subtitle, height = 300, imageSrc, style }) {
  /* Height travels as a custom property so a breakpoint can shrink it; an
     inline min-height could not be overridden from the stylesheet. */
  return (
    <header className="mbs-page-header" style={{ '--mbs-ph-h': height + 'px', ...style }}>
      {imageSrc && <img src={imageSrc} alt="" style={{
        position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: .35
      }} />}
      <div style={{ position: 'relative', zIndex: 2, padding: '24px' }}>
        <h1 style={{
          fontFamily: 'var(--mbs-font-serif)', fontSize: 'var(--mbs-fs-h1)', fontWeight: 'var(--mbs-fw-bold)',
          color: 'var(--mbs-white)', letterSpacing: 'var(--mbs-tr-title)', margin: '0 0 10px'
        }}>{title}</h1>
        {subtitle && <p style={{
          fontSize: 'var(--mbs-fs-body)', color: 'var(--mbs-on-dark-50)',
          maxWidth: '480px', margin: '0 auto', lineHeight: 'var(--mbs-lh-body)'
        }}>{subtitle}</p>}
      </div>
    </header>
  );
}

/* ── Modal ──────────────────────────────────────────────────────────────────
   Real dialog semantics: labelled by its own title, focus moved in on open,
   tab cycled inside, focus returned to the opener on close. A disabled button
   (the "Fully booked" footer) is not a tab stop, so it must not count as the
   last stop of the cycle, or Tab walks out of the dialog. A dialog opened from
   a deep link has no opener; focus then goes to the page's h1, so the next Tab
   starts from the top of the content instead of from nowhere. */

const MODAL_FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function Modal({ open = true, tag, title, meta = [], children, footer, onClose, closeLabel = 'Close dialog', style }) {
  const panelRef = React.useRef(null);
  const openerRef = React.useRef(null);
  const titleId = useUid();

  React.useEffect(() => {
    if (!open) return;
    openerRef.current = document.activeElement;
    const panel = panelRef.current;
    if (panel) {
      const first = panel.querySelector(MODAL_FOCUSABLE);
      (first || panel).focus();
    }
    const onKey = e => {
      if (e.key !== 'Tab' || !panel) return;
      const f = [...panel.querySelectorAll(MODAL_FOCUSABLE)]
        .filter(el => el.offsetParent !== null);
      if (!f.length) { e.preventDefault(); panel.focus(); return; }
      const first = f[0], last = f[f.length - 1];
      const at = document.activeElement;
      if (!panel.contains(at) || at === panel) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
      else if (e.shiftKey && at === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      const opener = openerRef.current;
      if (opener && opener !== document.body && opener.isConnected && opener.focus) { opener.focus(); return; }
      const h1 = document.querySelector('main h1');
      if (h1) { h1.setAttribute('tabindex', '-1'); h1.focus(); }
    };
  }, [open]);

  if (!open) return null;
  return (
    <div onClick={e => { if (e.target === e.currentTarget && onClose) onClose(); }}
      style={{
        position: 'absolute', inset: 0, background: 'var(--mbs-scrim)',
        backdropFilter: 'var(--mbs-blur-scrim)', display: 'flex', alignItems: 'center',
        justifyContent: 'center', padding: '24px', zIndex: 200
      }}>
      <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        style={{
          background: 'var(--mbs-white)', borderRadius: 'var(--mbs-r-lg)', maxWidth: '640px',
          width: '100%', maxHeight: '90%', overflowY: 'auto', boxShadow: 'var(--mbs-sh-xl)', ...style
        }}>
        <div style={{
          background: 'var(--mbs-primary)', padding: '32px 36px',
          borderRadius: 'var(--mbs-r-lg) var(--mbs-r-lg) 0 0', position: 'relative'
        }} data-on-navy="">
          {onClose && (
            <button type="button" onClick={onClose} aria-label={closeLabel} style={{
              position: 'absolute', top: '16px', right: '16px', width: '36px', height: '36px',
              borderRadius: '50%', background: 'var(--mbs-on-dark-control)', border: 'none',
              color: 'var(--mbs-on-dark-70)', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}><Icon name="close" size="18px" /></button>
          )}
          {tag && <span style={{
            display: 'inline-block', fontSize: 'var(--mbs-fs-badge)', fontWeight: 'var(--mbs-fw-semibold)',
            letterSpacing: 'var(--mbs-tr-badge)', textTransform: 'uppercase', color: 'var(--mbs-primary)',
            background: 'var(--mbs-accent-surface)', padding: '4px 12px',
            borderRadius: 'var(--mbs-r-pill)', marginBottom: '14px'
          }}>{tag}</span>}
          <h2 id={titleId} style={{
            fontFamily: 'var(--mbs-font-serif)', fontSize: '24px', fontWeight: 'var(--mbs-fw-bold)',
            color: 'var(--mbs-white)', margin: 0
          }}>{title}</h2>
          {meta.length > 0 && <div style={{
            display: 'flex', gap: '20px', flexWrap: 'wrap', fontSize: 'var(--mbs-fs-ui)',
            color: 'var(--mbs-on-dark-50)', marginTop: '12px'
          }}>{meta.map((m, i) => <span key={i}>{m}</span>)}</div>}
        </div>
        <div style={{ padding: '32px 36px' }}>
          {children}
          {footer && <div style={{ marginTop: '28px' }}>{footer}</div>}
        </div>
      </div>
    </div>
  );
}

/* ── Field ──────────────────────────────────────────────────────────────────
   The label is bound to its control, so clicking it focuses the field and a
   screen reader announces a name. Errors are announced when they appear. */

function Field({ label, children, help, error, required, htmlFor, style }) {
  const auto = useUid();
  const id = htmlFor || auto;
  const msgId = id + '-msg';
  const control = React.isValidElement(children)
    ? React.cloneElement(children, {
        id,
        invalid: error ? true : children.props.invalid,
        required: required || children.props.required,
        'aria-describedby': (error || help) ? msgId : undefined,
        'aria-invalid': error ? 'true' : undefined
      })
    : children;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '20px', ...style }}>
      {label && (
        <label htmlFor={id} style={{
          fontSize: '13.5px', fontWeight: 'var(--mbs-fw-semibold)', lineHeight: 1.4,
          color: 'var(--mbs-primary)'
        }}>
          {label}
          {required && <span aria-hidden="true" style={{ color: 'var(--mbs-danger)', marginLeft: '4px' }}>*</span>}
        </label>
      )}
      {control}
      {(error || help) && (
        <span id={msgId} role={error ? 'alert' : undefined}
          style={{ fontSize: '12px', color: error ? 'var(--mbs-danger)' : 'var(--mbs-secondary)' }}>
          {error || help}
        </span>
      )}
    </div>
  );
}

/* ── SectionHeading ─────────────────────────────────────────────────────────
   The gold eyebrow above every section title was brand gold on white (2.65:1)
   and gold at 80% alpha on navy (3.1:1). The divider rule keeps the brand gold:
   it is a graphic, not text. */

function SectionHeading({ label, title, desc, divider = true, tone = 'light', align = 'left', style }) {
  const light = tone === 'light';
  const center = align === 'center';
  /* One heading line per section, and it is the descriptive title: the line
     that makes the argument ("Cross-university by design, not by exception.")
     rather than the generic label above it ("What makes us different"). The
     short label only renders when a section has no title. No eyebrow. */
  const heading = title || label;
  return (
    <div style={{ textAlign: align, ...style }}>
      {heading && <h2 style={{
        fontFamily: 'var(--mbs-font-serif)', fontSize: 'var(--mbs-fs-h2)',
        fontWeight: 'var(--mbs-fw-bold)', lineHeight: 'var(--mbs-lh-title)',
        letterSpacing: 'var(--mbs-tr-title)', margin: 0,
        color: light ? 'var(--mbs-primary)' : 'var(--mbs-white)'
      }}>{heading}</h2>}
      {divider && <div style={{
        width: 'var(--mbs-divider-w)', height: '2px', background: 'var(--mbs-accent)',
        borderRadius: '2px', margin: center ? '18px auto 28px' : '18px 0 28px'
      }} />}
      {desc && <p style={{
        fontSize: 'var(--mbs-fs-body)', lineHeight: 'var(--mbs-lh-prose)', maxWidth: '560px',
        margin: center ? '0 auto' : 0, color: light ? 'var(--mbs-secondary)' : 'var(--mbs-on-dark-50)'
      }}>{desc}</p>}
    </div>
  );
}

/* ── Button ─────────────────────────────────────────────────────────────────
   Navy on brand gold is 4.00:1 at 13px; the gold fill moves to the surface
   value, which clears 4.93:1, and the hover fill to the pale gold (6.0:1). A <button> also defaults to type="button" now, so
   one dropped into a form cannot submit it by accident. */

const BTN_SIZES = {
  sm: { padding: '9px 18px', fontSize: '11.5px' },
  md: { padding: '13px 28px', fontSize: '13px' },
  lg: { padding: '15px 34px', fontSize: '14px' }
};
const BTN_VARIANTS = {
  gold: { background: 'var(--mbs-accent-surface)', color: 'var(--mbs-primary)', borderColor: 'transparent' },
  navy: { background: 'var(--mbs-primary)', color: 'var(--mbs-white)', borderColor: 'transparent' },
  outline: { background: 'transparent', color: 'var(--mbs-primary)', borderColor: 'var(--mbs-border)' },
  ghost: { background: 'transparent', color: 'var(--mbs-secondary)', borderColor: 'transparent' },
  onNavy: { background: 'var(--mbs-on-dark-fill-hi)', color: 'var(--mbs-on-dark-70)', borderColor: 'var(--mbs-on-dark-border)' }
};
const BTN_HOVER = {
  gold: { background: 'var(--mbs-accent-light)' }, /* brand gold under navy text was 4.00:1 */
  navy: { background: 'var(--mbs-primary-hover)' },
  outline: { borderColor: 'var(--mbs-accent)', color: 'var(--mbs-accent-text)' },
  ghost: { color: 'var(--mbs-primary)' },
  onNavy: { borderColor: 'var(--mbs-accent-border)', color: 'var(--mbs-white)' }
};

function Button({ children, variant = 'gold', size = 'md', href, block, disabled, onClick, type, style, ...rest }) {
  const [hover, setHover] = React.useState(false);
  const base = {
    display: block ? 'flex' : 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
    width: block ? '100%' : undefined, fontFamily: 'var(--mbs-font-sans)',
    fontWeight: 'var(--mbs-fw-semibold)', letterSpacing: 'var(--mbs-tr-btn)', lineHeight: 1,
    whiteSpace: 'nowrap', borderRadius: 'var(--mbs-r-sm)', border: '1.5px solid transparent',
    textDecoration: 'none', cursor: disabled ? 'default' : 'pointer',
    transition: 'all var(--mbs-dur) var(--mbs-ease)', opacity: disabled ? 0.45 : 1,
    pointerEvents: disabled ? 'none' : undefined,
    transform: hover && !disabled ? 'translateY(var(--mbs-lift))' : 'none',
    ...BTN_SIZES[size], ...BTN_VARIANTS[variant],
    ...(hover && !disabled ? BTN_HOVER[variant] : null), ...style
  };
  const Tag = href ? 'a' : 'button';
  return (
    <Tag href={href} onClick={onClick} style={base} className="mbs-btn"
      type={href ? undefined : (type || 'button')}
      disabled={href ? undefined : disabled}
      aria-disabled={href && disabled ? 'true' : undefined}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} {...rest}>
      {children}
    </Tag>
  );
}

/* ── Card ───────────────────────────────────────────────────────────────────
   Upstream mixed the `border` shorthand (always set) with a `borderColor`
   longhand added only on hover. React clears a style property that's absent
   from the next render's style object — but clearing just borderColor after
   border had set all four sides leaves the shorthand's expansion corrupted in
   the DOM, so on mouseleave the card falls back to the browser default border
   color (currentColor — the inherited navy text), which reads as a permanent
   dark outline stuck on the card long after the pointer has left. Fix: never
   mix border with borderColor — every render sets the same three longhands
   (borderWidth/Style/Color), so no key is ever added or removed between the
   hovered and unhovered style objects. */
function Card({ children, tone = 'light', hover = true, accent, padding = '28px', style, onClick, ...rest }) {
  const [over, setOver] = React.useState(false);
  const dark = tone === 'navy';
  const lit = hover && over;
  const base = {
    position: 'relative',
    overflow: accent ? 'hidden' : undefined,
    background: dark ? (lit ? 'var(--mbs-primary-hover)' : 'var(--mbs-primary)') : 'var(--mbs-surface-card)',
    borderWidth: '1px', borderStyle: 'solid',
    borderColor: dark ? 'transparent' : (lit ? 'var(--mbs-accent-border)' : 'var(--mbs-border)'),
    borderRadius: 'var(--mbs-r)',
    padding,
    boxShadow: dark ? 'var(--mbs-sh-sm)' : (lit ? 'var(--mbs-sh-md)' : 'var(--mbs-sh-xs)'),
    color: dark ? 'var(--mbs-on-dark-50)' : undefined,
    transition: 'all var(--mbs-dur-slow) var(--mbs-ease)',
    cursor: onClick ? 'pointer' : undefined,
    transform: (!dark && !accent && lit) ? 'translateY(var(--mbs-lift-card))' : 'none',
    ...style
  };
  return (
    <div style={base} onClick={onClick}
      onMouseEnter={() => setOver(true)} onMouseLeave={() => setOver(false)} {...rest}>
      {accent && <span style={{
        position: 'absolute', top: 0, left: 0, width: '3px', height: '100%',
        transform: over ? 'scaleY(1)' : 'scaleY(0)', transformOrigin: 'top', background: 'var(--mbs-accent)',
        borderRadius: '0 0 2px 2px', transition: 'transform var(--mbs-dur-slow) var(--mbs-ease)'
      }} />}
      {children}
    </div>
  );
}

/* ── Badge ──────────────────────────────────────────────────────────────────
   Navy on brand gold was 4.00:1 and gold on navy 4.00:1; both move to the
   surface gold. Status chips keep their hues via the lifted --mbs-ok / --mbs-warn. */

const BADGE_VARIANTS = {
  tag: { background: 'var(--mbs-primary)', color: 'var(--mbs-accent-on-dark)' },
  gold: { background: 'var(--mbs-accent-surface)', color: 'var(--mbs-primary)' },
  goldSoft: { background: 'var(--mbs-accent-soft)', color: 'var(--mbs-accent-text)', border: '1px solid var(--mbs-accent-border)' },
  navy: { background: 'var(--mbs-primary)', color: 'var(--mbs-white)' },
  neutral: { background: 'var(--mbs-cream)', color: 'var(--mbs-secondary)' },
  outline: { background: 'transparent', color: 'var(--mbs-secondary)', border: '1px solid var(--mbs-border)' },
  ok: { background: 'var(--mbs-ok-bg)', color: 'var(--mbs-ok)' },
  warn: { background: 'var(--mbs-warn-bg)', color: 'var(--mbs-warn)' },
  info: { background: 'var(--mbs-info-bg)', color: 'var(--mbs-info)' },
  danger: { background: 'var(--mbs-danger-bg)', color: 'var(--mbs-danger)' }
};

function Badge({ children, variant = 'gold', dot, style }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: '6px', fontFamily: 'var(--mbs-font-sans)',
      fontWeight: 'var(--mbs-fw-semibold)', fontSize: 'var(--mbs-fs-badge)',
      letterSpacing: 'var(--mbs-tr-btn)', textTransform: 'uppercase', lineHeight: 1,
      padding: '4px 11px', borderRadius: 'var(--mbs-r-pill)', ...BADGE_VARIANTS[variant], ...style
    }}>
      {dot && <span style={{ width: '.5em', height: '.5em', borderRadius: '50%', background: 'currentColor' }} />}
      {children}
    </span>
  );
}

/* ── PrincipleCard / StepCard / FaqItem / Timeline ──────────────────────────
   Four cards that each titled themselves with an h4 directly under a section's
   h2, skipping a level. They are h3 now. StepCard's body text was white at 45%
   on navy (3.5:1) and Timeline's dates were brand gold (2.65:1). */

function PrincipleCard({ icon, title, children, style }) {
  const [over, setOver] = React.useState(false);
  return (
    <div data-on-navy="" onMouseEnter={() => setOver(true)} onMouseLeave={() => setOver(false)} style={{
      display: 'flex', gap: '14px', alignItems: 'flex-start', padding: '18px',
      borderRadius: 'var(--mbs-r)', background: over ? 'var(--mbs-primary-hover)' : 'var(--mbs-primary)',
      boxShadow: 'var(--mbs-sh-sm)', transition: 'background var(--mbs-dur) var(--mbs-ease)', ...style
    }}>
      <div style={{
        width: '32px', height: '32px', borderRadius: 'var(--mbs-r-sm)', background: 'var(--mbs-accent-tile)',
        border: '1px solid var(--mbs-accent-tile-border)', display: 'flex', alignItems: 'center',
        justifyContent: 'center', flexShrink: 0, fontSize: '14px', color: 'var(--mbs-accent-on-dark)'
      }}>{icon}</div>
      <div>
        <h3 style={{
          fontFamily: 'var(--mbs-font-sans)', fontSize: 'var(--mbs-fs-ui)',
          fontWeight: 'var(--mbs-fw-semibold)', color: 'var(--mbs-white)', margin: '0 0 3px'
        }}>{title}</h3>
        <p style={{ fontSize: 'var(--mbs-fs-meta)', color: 'var(--mbs-on-dark-50)', lineHeight: 'var(--mbs-lh-tight)', margin: 0 }}>{children}</p>
      </div>
    </div>
  );
}

function StepCard({ number, title, children, style }) {
  return (
    <div data-on-navy="" style={{
      textAlign: 'center', padding: '32px 16px', background: 'var(--mbs-primary)',
      border: '1px solid var(--mbs-primary)', borderRadius: 'var(--mbs-r)',
      boxShadow: 'var(--mbs-sh-sm)', ...style
    }}>
      <div className="mbs-tabular" style={{
        width: '48px', height: '48px', borderRadius: 'var(--mbs-r-sm)',
        background: 'var(--mbs-accent-surface)', display: 'flex', alignItems: 'center',
        justifyContent: 'center', margin: '0 auto 14px', fontFamily: 'var(--mbs-font-serif)',
        fontSize: '18px', fontWeight: 'var(--mbs-fw-bold)', color: 'var(--mbs-primary)'
      }}>{number}</div>
      <h3 style={{
        fontFamily: 'var(--mbs-font-sans)', fontSize: 'var(--mbs-fs-ui)',
        fontWeight: 'var(--mbs-fw-semibold)', color: 'var(--mbs-white)', margin: '0 0 6px'
      }}>{title}</h3>
      <p style={{ fontSize: 'var(--mbs-fs-meta)', color: 'var(--mbs-on-dark-50)', lineHeight: 1.6, margin: 0 }}>{children}</p>
    </div>
  );
}

/* FaqItem's toggle was a <div onClick> with a ▾ character: not focusable, not
   operable by keyboard, and announced as nothing. It is a <button> with the
   kit's own chevron now; the panel is properly associated with it. */

function FaqItem({ question, children, defaultOpen = false, style }) {
  const [open, setOpen] = React.useState(defaultOpen);
  const id = useUid();
  return (
    <div style={{
      background: 'var(--mbs-white)', border: '1px solid var(--mbs-border)',
      borderRadius: 'var(--mbs-r)', overflow: 'hidden', boxShadow: 'var(--mbs-sh-xs)', ...style
    }}>
      <h3 style={{ margin: 0 }}>
        <button type="button" className="mbs-faq-btn" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-controls={id}
          style={{
            width: '100%', padding: '20px 24px', cursor: 'pointer', display: 'flex',
            justifyContent: 'space-between', alignItems: 'center', gap: '16px',
            background: 'transparent', border: 0, textAlign: 'left',
            fontFamily: 'var(--mbs-font-sans)', fontSize: 'var(--mbs-fs-h4)',
            fontWeight: 'var(--mbs-fw-semibold)', color: 'var(--mbs-primary)'
          }}>
          {question}
          <Icon name="chevronDown" size="18px" style={{
            color: 'var(--mbs-accent-text)', flexShrink: 0,
            transform: open ? 'rotate(180deg)' : 'none',
            transition: 'transform var(--mbs-dur) var(--mbs-ease)'
          }} />
        </button>
      </h3>
      {open && (
        <div id={id} style={{ padding: '0 24px 20px' }}>
          <p style={{ fontSize: 'var(--mbs-fs-body-sm)', color: 'var(--mbs-secondary)', lineHeight: 'var(--mbs-lh-prose)', margin: 0 }}>{children}</p>
        </div>
      )}
    </div>
  );
}

/* Timeline becomes an <ol> — it is an ordered sequence of dates — and the past
   markers' gold date text moves to the AA-safe gold. Visually identical. */

function Timeline({ items = [], style }) {
  return (
    <ol style={{ position: 'relative', paddingLeft: '32px', listStyle: 'none', margin: 0, ...style }}>
      <span aria-hidden="true" style={{
        position: 'absolute', left: '6px', top: '6px', bottom: '6px', width: '2px', background: 'var(--mbs-border)'
      }} />
      {items.map((it, i) => (
        <li key={i} style={{ position: 'relative', marginBottom: i === items.length - 1 ? 0 : '24px' }}>
          <span aria-hidden="true" style={{
            position: 'absolute', left: '-32px', top: '5px', width: '12px', height: '12px',
            borderRadius: '50%', background: it.upcoming ? 'var(--mbs-white)' : 'var(--mbs-accent)',
            border: it.upcoming ? '2px solid var(--mbs-border)' : 'none',
            boxShadow: '0 0 0 3px var(--mbs-white)'
          }} />
          <div style={{
            fontSize: 'var(--mbs-fs-label)', fontWeight: 'var(--mbs-fw-bold)',
            letterSpacing: 'var(--mbs-tr-badge)', textTransform: 'uppercase',
            color: it.upcoming ? 'var(--mbs-muted)' : 'var(--mbs-accent-text)',
            marginBottom: '4px'
          }}>{it.date}</div>
          <h3 style={{
            fontFamily: 'var(--mbs-font-sans)', fontSize: 'var(--mbs-fs-h4)',
            fontWeight: 'var(--mbs-fw-semibold)', color: 'var(--mbs-primary)', margin: '0 0 4px'
          }}>{it.title}</h3>
          {it.description && <p style={{ fontSize: 'var(--mbs-fs-ui)', color: 'var(--mbs-secondary)', lineHeight: 1.6, margin: 0 }}>{it.description}</p>}
        </li>
      ))}
    </ol>
  );
}

/* ── EventListItem ──────────────────────────────────────────────────────────
   The row was a <div onClick>: the entire events list could not be reached or
   opened from a keyboard. The title is a real button now, stretched over the
   row by a pseudo-element, so the whole card stays clickable while the heading
   stays a heading and the control gets a proper name. The gold date chip moves
   to the surface gold (navy on brand gold was 4.00:1 for the month). */

function EventListItem({ day, month, title, tag, status, children, location, time, onClick, style }) {
  const [over, setOver] = React.useState(false);
  return (
    <div className={'mbs-eventrow' + (onClick ? ' mbs-rowcard' : '')}
      onMouseEnter={() => setOver(true)} onMouseLeave={() => setOver(false)}
      style={{
        background: 'var(--mbs-white)',
        border: '1px solid ' + (over ? 'var(--mbs-accent-tile-border)' : 'var(--mbs-border)'),
        borderRadius: 'var(--mbs-r)', overflow: 'hidden', boxShadow: 'var(--mbs-sh-xs)',
        transition: 'all var(--mbs-dur-slow) var(--mbs-ease)', ...style
      }}>
      <div className="mbs-eventrow-date">
        <span className="mbs-tabular mbs-eventrow-day">{day}</span>
        <span className="mbs-eventrow-month">{month}</span>
      </div>
      <div className="mbs-eventrow-body">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px', flexWrap: 'wrap' }}>
          <h3 style={{
            fontFamily: 'var(--mbs-font-serif)', fontSize: 'var(--mbs-fs-card-title)',
            fontWeight: 'var(--mbs-fw-semibold)', color: 'var(--mbs-primary)', margin: 0
          }}>
            {onClick
              ? <button type="button" className="mbs-rowcard-target" onClick={onClick}>{title}</button>
              : title}
          </h3>
          {tag && <Badge variant="gold">{tag}</Badge>}
          {status && <Badge variant="tag">{status}</Badge>}
        </div>
        <p style={{ fontSize: 'var(--mbs-fs-ui)', color: 'var(--mbs-secondary)', lineHeight: 1.6, margin: '0 0 8px' }}>{children}</p>
        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', fontSize: '11px', color: 'var(--mbs-muted)' }}>
          {location && <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><Icon name="pin" size="12px" />{location}</span>}
          {time && <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><Icon name="clock" size="12px" />{time}</span>}
        </div>
      </div>
    </div>
  );
}

/* ── EventCard ──────────────────────────────────────────────────────────────
   Only patched because it reaches for the bundle's own private Badge, which the
   namespace patch cannot reach — its tags kept rendering at 4.00:1. Composition
   is otherwise byte-for-byte the original. */

function EventCard({ icon, title, children, tags = [], onClick, style }) {
  return (
    <DS.Card accent onClick={onClick} style={style}>
      {icon && <div style={{ fontSize: '24px', marginBottom: '14px', lineHeight: 1 }}>{icon}</div>}
      <h3 style={{
        fontFamily: 'var(--mbs-font-serif)', fontSize: 'var(--mbs-fs-card-title)',
        fontWeight: 'var(--mbs-fw-semibold)', color: 'var(--mbs-primary)', margin: '0 0 8px'
      }}>{title}</h3>
      <p style={{ fontSize: 'var(--mbs-fs-card)', color: 'var(--mbs-secondary)', lineHeight: 'var(--mbs-lh-body)', margin: 0 }}>{children}</p>
      {tags.length > 0 && (
        <div style={{ display: 'flex', gap: '6px', marginTop: '14px', flexWrap: 'wrap' }}>
          {tags.map(t => <Badge key={t} variant="tag">{t}</Badge>)}
        </div>
      )}
    </DS.Card>
  );
}

/* ── Checkbox ───────────────────────────────────────────────────────────────
   16px is below the 24px minimum target; the box grows and the label picks up
   enough padding that the whole row is comfortably tappable. */

function Checkbox({ label, style, ...rest }) {
  return (
    <label style={{
      display: 'inline-flex', alignItems: 'center', gap: '10px', minHeight: '24px',
      padding: '2px 0', fontSize: 'var(--mbs-fs-ui)', color: 'var(--mbs-secondary)',
      cursor: 'pointer', ...style
    }}>
      <input type="checkbox" style={{ accentColor: 'var(--mbs-accent-text)', width: '18px', height: '18px', margin: 0, flexShrink: 0 }} {...rest} />
      {label}
    </label>
  );
}

/* ── StatTile ───────────────────────────────────────────────────────────────
   The gold figure was brand gold on white: 2.65:1 against a 3:1 requirement
   even at 40px. */

function StatTile({ value, label, tone = 'navy', style }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', ...style }}>
      <span className="mbs-tabular" style={{
        fontFamily: 'var(--mbs-font-serif)', fontWeight: 'var(--mbs-fw-bold)', fontSize: '40px',
        lineHeight: 1, color: tone === 'gold' ? 'var(--mbs-accent-text)' : 'var(--mbs-primary)'
      }}>{value}</span>
      <span style={{
        fontSize: 'var(--mbs-fs-label)', textTransform: 'uppercase', letterSpacing: '1.5px',
        fontWeight: 'var(--mbs-fw-bold)', color: 'var(--mbs-secondary)'
      }}>{label}</span>
    </div>
  );
}

/* ── MemberCard ─────────────────────────────────────────────────────────────
   Role badge moves to the AA-safe gold; the placeholder initials and "Foto"
   label were 1.6–1.8:1 and are lifted enough to read while staying obviously
   unfilled. The name is an h3 so the section's h2 is not skipped. */

function MemberCard({ name, role, initials, description, photoSrc, photoStyle, style }) {
  const [over, setOver] = React.useState(false);
  /* The hover lift used to live on the same element as the rounded
     overflow:hidden clip. Safari won't reliably round-clip an element that
     also carries a transform, which let a hairline sliver of whatever sits
     behind the photo show past the curve on one side. Moving the transform
     to this outer, unclipped wrapper and keeping the clip on an inner
     element that never transforms avoids the bug outright. */
  return (
    <div onMouseEnter={() => setOver(true)} onMouseLeave={() => setOver(false)} style={{
      transform: over ? 'translateY(var(--mbs-lift-card))' : 'none',
      transition: 'transform var(--mbs-dur-slow) var(--mbs-ease)', ...style
    }}>
      <div style={{
        textAlign: 'center', borderRadius: 'var(--mbs-r)', background: 'var(--mbs-white)', overflow: 'hidden',
        border: '1px solid ' + (over ? 'var(--mbs-accent-border)' : 'var(--mbs-border)'),
        boxShadow: over ? 'var(--mbs-sh-lg)' : 'var(--mbs-sh-xs)',
        transition: 'all var(--mbs-dur-slow) var(--mbs-ease)'
      }}>
        <div style={{
          width: '100%', aspectRatio: photoSrc ? '4 / 5' : '1 / 1', background: photoSrc ? 'var(--mbs-white)' : 'var(--mbs-primary)', display: 'flex',
          flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '8px',
          borderBottom: '3px solid var(--mbs-accent)', overflow: 'hidden', position: 'relative'
        }}>
          {photoSrc ? (
            <img src={window.MBS_URL ? window.MBS_URL(photoSrc) : photoSrc} alt={name} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', ...photoStyle }} />
          ) : (
            <React.Fragment>
              <span aria-hidden="true" style={{
                fontFamily: 'var(--mbs-font-serif)', fontSize: '40px', fontWeight: 'var(--mbs-fw-bold)',
                color: 'var(--mbs-accent-on-dark)', letterSpacing: '2px', opacity: .5
              }}>{initials}</span>
              <span style={{
                fontSize: '10px', fontWeight: 'var(--mbs-fw-semibold)', color: 'var(--mbs-on-dark-35)',
                letterSpacing: '2px', textTransform: 'uppercase'
              }}>Foto</span>
            </React.Fragment>
          )}
        </div>
        <div style={{ padding: '24px 20px 28px' }}>
          <h3 style={{
            fontFamily: 'var(--mbs-font-sans)', fontSize: 'var(--mbs-fs-h4)',
            fontWeight: 'var(--mbs-fw-semibold)', color: 'var(--mbs-primary)', margin: '0 0 4px'
          }}>{name}</h3>
          <div style={{
            fontSize: 'var(--mbs-fs-badge)', color: 'var(--mbs-accent-text)', fontWeight: 'var(--mbs-fw-bold)',
            letterSpacing: '1.5px', textTransform: 'uppercase', marginBottom: '10px'
          }}>{role}</div>
          <p style={{ fontSize: 'var(--mbs-fs-ui)', color: 'var(--mbs-secondary)', lineHeight: 'var(--mbs-lh-tight)', margin: 0 }}>{description}</p>
        </div>
      </div>
    </div>
  );
}

/* ── DataTable ──────────────────────────────────────────────────────────────
   Wrapped so a wide table scrolls inside its own box instead of forcing the
   page sideways. */

const BaseDataTable = DS.DataTable;
function DataTable(props) {
  return (
    <div className="mbs-table-scroll" tabIndex={0} role="group" aria-label="Tabelle, seitlich scrollbar">
      <BaseDataTable {...props} />
    </div>
  );
}

Object.assign(DS, { Icon, Section, SiteHeader, SiteFooter, PageHeader,
  Modal, Field, DataTable, StatTile, MemberCard, SectionHeading, Button, Card,
  Badge, PrincipleCard, StepCard, FaqItem, Timeline, EventListItem,
  EventCard, Checkbox });

})();

/* ── Scroll-reveal engine ────────────────────────────────────────────────────
   Content is fully visible by default. This engine — and only when motion is
   allowed — adds `mbs-reveal` to <html>, which switches on the hidden pre-state
   for [data-reveal]/[data-stagger] elements, then adds `is-in` as each enters
   the viewport so CSS can bring it home. If the engine never runs (reduced
   motion, or a script error), nothing is ever hidden. A MutationObserver picks
   up nodes React renders after mount, so it works for the multi-page pages and
   the standalone SPA alike. */
(function () {
  if (typeof document === 'undefined' || !window.IntersectionObserver || !window.MutationObserver) return;
  try { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (e) { /* no matchMedia — proceed */ }

  document.documentElement.classList.add('mbs-reveal');

  const io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });

  const observe = el => { if (el && !el.__mbsSeen) { el.__mbsSeen = true; io.observe(el); } };
  const scan = root => {
    if (root.matches && root.matches('[data-reveal],[data-stagger]')) observe(root);
    if (root.querySelectorAll) root.querySelectorAll('[data-reveal],[data-stagger]').forEach(observe);
  };

  const mo = new MutationObserver(function (muts) {
    muts.forEach(function (m) {
      m.addedNodes.forEach(function (n) { if (n.nodeType === 1) scan(n); });
    });
  });

  const start = () => { scan(document); if (document.body) mo.observe(document.body, { childList: true, subtree: true }); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  /* A hidden tab freezes CSS transitions, so a scroll reveal caught mid-hide can
     sit at opacity 0 until the tab is shown again. Re-scan when the page becomes
     visible so the observer re-evaluates what is now on screen. */
  document.addEventListener('visibilitychange', function () { if (!document.hidden) scan(document); });

  /* Ultimate failsafe: content must never stay hidden. After a grace period drop
     the arming class entirely — the hidden pre-state stops applying and every
     block is visible at once, with no dependence on a transition completing.
     The timer is throttled while hidden and fires once the tab is shown, so a
     backgrounded tab reveals as soon as it is looked at. */
  setTimeout(function () { document.documentElement.classList.remove('mbs-reveal'); }, 6000);
})();
