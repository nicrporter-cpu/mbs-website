const { Button, Badge, Card, SectionHeading, StatTile, Avatar, Icon,
  Field, Input, Select, Textarea, Checkbox, FormNote,
  SiteHeader, SiteFooter, Hero, PageHeader, PrincipleCard, StepCard, EventCard,
  EventListItem, MemberCard, ProfileCard, FaqItem, Timeline, DataTable, Modal,
  Section } = window.MBSDesignSystem_f206f7;

/* /newsletter/            mode "confirm":     link from the double opt-in email
   /newsletter/unsubscribe/ mode "unsubscribe": link for future newsletter emails

   The token sits after "#" (#t=... or #u=...), so it never reaches the web
   server. Opening the page does nothing by itself: mail scanners open links
   automatically, so only the button click POSTs the token to the Worker
   (worker/src/newsletter.js). build/build.py marks both pages noindex and
   leaves out the analytics script. */

function nlTokenFromHash(key) {
  try { return new URLSearchParams(window.location.hash.slice(1)).get(key) || ''; } catch (e) { return ''; }
}

/* The address inside the token, only to show it. The Worker checks the
   signature; the page trusts nothing it reads here. */
function nlAddressFromToken(token) {
  try {
    const part = token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(part), c => c.charCodeAt(0));
    const payload = JSON.parse(new TextDecoder().decode(bytes));
    return typeof payload.e === 'string' && payload.e.length <= 254 ? payload.e : '';
  } catch (e) {
    return '';
  }
}

const NL_ERRORS = {
  invalid_token: 'errInvalid', expired: 'errExpired', consent_version: 'errVersion',
  unsubscribed: 'errUnsubscribed', rate_limited: 'errRateLimited'
};

function NewsletterScreen({ C, mode = 'confirm' }) {
  const P = C.newsletterPage;
  const unsubscribe = mode === 'unsubscribe';
  const [token] = React.useState(() => nlTokenFromHash(unsubscribe ? 'u' : 't'));
  const address = React.useMemo(() => nlAddressFromToken(token), [token]);
  // ready | sending | done | already | error
  const [state, setState] = React.useState(token && address ? 'ready' : 'error');
  const [errorKey, setErrorKey] = React.useState(token ? (address ? null : 'errInvalid') : 'errMissing');
  const statusRef = React.useRef(null);

  React.useEffect(() => {
    if ((state === 'done' || state === 'already' || (state === 'error' && token)) && statusRef.current) statusRef.current.focus();
  }, [state]);

  const onClick = () => {
    setState('sending');
    window.MBS_NEWSLETTER_POST(unsubscribe ? 'unsubscribe' : 'confirm', token).then(result => {
      if (result.ok) { setState(result.already ? 'already' : 'done'); return; }
      setErrorKey(NL_ERRORS[result.error] || 'errSend');
      setState('error');
    });
  };

  const title = unsubscribe ? P.unsubTitle : P.confirmTitle;
  const finished = state === 'done' || state === 'already';
  const canRetry = state === 'error' && (errorKey === 'errSend' || errorKey === 'errRateLimited');

  return (
    <div>
      <PageHeader title={title} />
      <Section>
        <div style={{ maxWidth: 'var(--mbs-form-max)', margin: '0 auto' }}>
          <Card padding="40px" hover={false}>
            {finished ? (
              <div ref={statusRef} tabIndex={-1} role="status" className="mbs-status" style={{ textAlign: 'center' }}>
                <div style={{ color: 'var(--mbs-accent-text)', marginBottom: '14px' }}><Icon name="check" size="34px" /></div>
                <h2 style={{ fontFamily: 'var(--mbs-font-serif)', fontSize: '20px', margin: '0 0 8px' }}>
                  {unsubscribe ? P.unsubDoneTitle : P.confirmedTitle}
                </h2>
                <p style={{ fontSize: '14px', lineHeight: 1.8, margin: 0 }}>
                  {unsubscribe ? P.unsubDoneText : (state === 'already' ? P.alreadyText : P.confirmedText)}
                </p>
              </div>
            ) : (
              <div>
                <div className="mbs-label" style={{ marginBottom: '12px' }}>{P.label}</div>
                {state === 'error' && (
                  <div ref={statusRef} tabIndex={-1} role="alert" className="mbs-status" style={{
                    display: 'flex', alignItems: 'flex-start', gap: '10px', marginBottom: '20px',
                    padding: '14px 18px', borderRadius: 'var(--mbs-r-sm)',
                    background: 'var(--mbs-danger-bg)', color: 'var(--mbs-danger)',
                    fontSize: 'var(--mbs-fs-body-sm)', lineHeight: 1.6
                  }}>
                    <Icon name="close" size="17px" style={{ marginTop: '2px' }} />
                    <span>{P[errorKey]}</span>
                  </div>
                )}
                {(state !== 'error' || canRetry) && (
                  <React.Fragment>
                    <p style={{ fontSize: '15px', lineHeight: 1.8, margin: '0 0 8px' }}>{unsubscribe ? P.unsubText : P.confirmText}</p>
                    <p style={{ fontSize: '15px', fontWeight: 600, margin: '0 0 24px', overflowWrap: 'anywhere' }}>{address}</p>
                    <Button variant="navy" block onClick={onClick} disabled={state === 'sending'}>
                      {state === 'sending' ? (unsubscribe ? P.unsubscribing : P.confirming) : (unsubscribe ? P.unsubBtn : P.confirmBtn)}
                    </Button>
                  </React.Fragment>
                )}
              </div>
            )}
            <p style={{ marginTop: '20px', marginBottom: 0, fontSize: '12px', color: 'var(--mbs-secondary)', textAlign: 'center' }}>
              {P.privacyNote}<a href={window.MBS_ROUTES.datenschutz} style={{ color: 'inherit', textDecoration: 'underline' }}>{P.privacyLink}</a>{P.privacyEnd}
            </p>
          </Card>
        </div>
      </Section>
    </div>
  );
}
Object.assign(window, { NewsletterScreen });
