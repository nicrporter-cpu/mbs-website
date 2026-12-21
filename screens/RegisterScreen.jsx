/* The full list on purpose: the page shell uses these names too. */
const { Button, Badge, Card, SectionHeading, StatTile, Avatar, Icon,
  Field, Input, Select, Textarea, Checkbox, FormNote,
  SiteHeader, SiteFooter, Hero, PageHeader, PrincipleCard, StepCard, EventCard,
  EventListItem, MemberCard, ProfileCard, FaqItem, Timeline, DataTable, Modal,
  Section } = window.MBSDesignSystem_f206f7;

/* /register/?for=<event id>. Not ?event=, which would open the event dialog. */
const REGISTER_EVENT_ID = (function () {
  try { return new URLSearchParams(window.location.search).get('for'); } catch (e) { return null; }
})();

const registerUrl = id => ROUTES.register + '?for=' + encodeURIComponent(id);

/* Required fields in form order (phone is optional). Mirrored in worker/src/lib/validate.js. */
const REGISTER_ORDER = ['membership', 'firstname', 'lastname', 'email',
  'university', 'level', 'studyprogram', 'semester'];

function validateRegister(data, ev, J, R) {
  const errors = {};
  const messages = { ...J.required, ...R.required };
  REGISTER_ORDER.forEach(k => {
    if (!String(data.get(k) || '').trim()) errors[k] = messages[k];
  });
  const email = String(data.get('email') || '').trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errors.email = J.errEmail;
  const phone = String(data.get('phone') || '').trim();
  if (phone && !/^[+(\d][\d\s()\/.-]{5,24}$/.test(phone)) errors.phone = R.errPhone;
  if (ev.access === 'members' && data.get('membership') === 'Gast') errors.membership = R.errMembers;
  return errors;
}

/* [Bracketed] text in events.json is a board fill-in: it renders with the
   dashed placeholder underline (.mbs-ph), same convention as everywhere else. */
function withPh(text) {
  if (typeof text !== 'string' || text.indexOf('[') < 0) return text;
  return text.split(/(\[[^\]]*\])/).map((part, i) => part.startsWith('[')
    ? <span key={i} className="mbs-ph" style={{ whiteSpace: 'normal' }}>{part}</span>
    : <React.Fragment key={i}>{part}</React.Fragment>);
}

/* The event page: /register/?for=<id>. Everything an attendee needs before
   deciding, then the form. The optional parts (topics, schedule, speaker, …)
   only show when events.json has them. */
function EventPage({ C, ev, state }) {
  const P = C.register.page;
  const dlg = C.ui.dialog;
  const mapsUrl = 'https://www.google.com/maps/search/?api=1&query='
    + encodeURIComponent([ev.location, ev.address].filter(Boolean).join(', '));
  const facts = [
    [P.date, ev.weekday + ', ' + ev.date],
    [P.time, ev.time],
    [P.place, ev.location],
    ...(ev.details || [])
  ];
  const cta = state === 'open'
    ? <Button variant="gold" block href="#anmeldung">{P.cta}</Button>
    : <Button variant="gold" block disabled>{dlg[state]}</Button>;

  return (
    <div>
      <header className="mbs-evt-hero" data-on-navy="">
        <div className="mbs-evt-hero-inner">
          <a className="mbs-evt-back" href={ROUTES.calendar}>{P.back}</a>
          <div className="mbs-evt-hero-grid">
            <div>
              <div className="mbs-evt-badges">
                {ev.tag && <Badge variant="gold">{ev.tag}</Badge>}
                {ev.access === 'members' && <Badge variant="gold">{dlg.members}</Badge>}
              </div>
              <h1>{ev.title}</h1>
              {ev.subtitle && <p className="mbs-evt-sub">{ev.subtitle}</p>}
              <p className="mbs-evt-teaser">{ev.teaser}</p>
              <div className="mbs-evt-hero-cta">
                {state === 'open'
                  ? <Button variant="gold" size="lg" href="#anmeldung">{P.cta}</Button>
                  : <Badge variant="tag">{dlg[state]}</Badge>}
              </div>
            </div>
            <div className="mbs-evt-datecard">
              <span className="mbs-evt-date-day mbs-tabular">{ev.day}</span>
              <span className="mbs-evt-date-month">{ev.monthLong} {ev.iso.slice(0, 4)}</span>
              <span className="mbs-evt-date-line"><Icon name="calendar" size="15px" />{ev.weekday}</span>
              <span className="mbs-evt-date-line"><Icon name="clock" size="15px" />{ev.time}</span>
              <span className="mbs-evt-date-line"><Icon name="pin" size="15px" />{ev.location}</span>
            </div>
          </div>
        </div>
      </header>

      <Section>
        <div className="mbs-evt-layout">
          <div className="mbs-evt-main">
            <section className="mbs-evt-block">
              <h2>{P.about}</h2>
              <p>{ev.about}</p>
              <p>{ev.expect}</p>
            </section>

            {ev.topics && (
              <section className="mbs-evt-block">
                <h2>{P.topics}</h2>
                <ol className="mbs-evt-topics">
                  {ev.topics.map((t, i) => (
                    <li key={i}>
                      <Card padding="20px 24px" hover={false} className="mbs-evt-card-row">
                        <span className="mbs-evt-tile mbs-tabular" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                        <h3>{withPh(t)}</h3>
                      </Card>
                    </li>
                  ))}
                </ol>
                {ev.plus && (
                  <Card padding="20px 24px" hover={false} className="mbs-evt-card-row" style={{ marginTop: '12px' }}>
                    <span className="mbs-evt-tile" aria-hidden="true"><Icon name="mic" size="18px" /></span>
                    <p><Badge variant="gold" style={{ marginRight: '8px' }}>{P.plus}</Badge>{withPh(ev.plus)}</p>
                  </Card>
                )}
              </section>
            )}

            {ev.schedule && (
              <section className="mbs-evt-block">
                <h2>{P.schedule}</h2>
                <ol className="mbs-evt-schedule">
                  {ev.schedule.map(([time, label], i) => (
                    <li key={i}><span className="mbs-evt-schedule-time mbs-tabular">{time}</span><span>{withPh(label)}</span></li>
                  ))}
                </ol>
                <p className="mbs-evt-fine">{P.scheduleNote}</p>
              </section>
            )}

            {ev.speaker && (
              <section className="mbs-evt-block">
                <h2>{P.speaker}</h2>
                <Card padding="28px" hover={false} className="mbs-evt-card-row">
                  <span className="mbs-evt-tile mbs-evt-tile--round" aria-hidden="true"><Icon name="users" size="22px" /></span>
                  <div>
                    <h3>{withPh(ev.speaker.name)}</h3>
                    {ev.speaker.role && <p className="mbs-evt-speaker-role">{withPh(ev.speaker.role)}</p>}
                    {ev.speaker.bio && <p>{withPh(ev.speaker.bio)}</p>}
                  </div>
                </Card>
              </section>
            )}

            <section className="mbs-evt-block">
              <h2>{P.who}</h2>
              <p>{ev.audience}</p>
            </section>

            <section className="mbs-evt-block">
              <h2>{P.venue}</h2>
              <Card padding="28px" hover={false} className="mbs-evt-venue">
                <div className="mbs-evt-card-icon" aria-hidden="true"><Icon name="pin" size="24px" /></div>
                <h3>{ev.location}</h3>
                {ev.address && <p>{ev.address}</p>}
                {ev.venueNote && <p className="mbs-evt-fine">{withPh(ev.venueNote)}</p>}
                <a href={mapsUrl} target="_blank" rel="noopener noreferrer">{P.route}</a>
              </Card>
            </section>

            {ev.faq && (
              <section className="mbs-evt-block">
                <h2>{P.faq}</h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {ev.faq.map((f, i) => <FaqItem key={i} question={f.q}>{withPh(f.a)}</FaqItem>)}
                </div>
              </section>
            )}
          </div>

          <aside className="mbs-evt-aside">
            <Card padding="28px" hover={false} className="mbs-evt-glance">
              <div className="mbs-evt-card-icon" aria-hidden="true"><Icon name="calendar" size="24px" /></div>
              <h2>{P.glance}</h2>
              <dl>
                {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{withPh(v)}</dd></div>)}
              </dl>
              {cta}
            </Card>
          </aside>
        </div>
      </Section>

      <Section tone="alt" id="anmeldung" className="mbs-evt-form-sec">
        <div style={{ maxWidth: 'var(--mbs-form-max)', margin: '0 auto' }}>
          <SectionHeading title={P.formTitle} desc={state === 'open' ? P.formDesc : undefined}
            align="center" style={{ marginBottom: '36px' }} />
          {state === 'open' ? <RegisterForm C={C} ev={ev} /> : (
            <Card padding="40px" hover={false} style={{ textAlign: 'center' }}>
              <h3 style={{ fontFamily: 'var(--mbs-font-serif)', fontSize: '22px', margin: '0 0 8px' }}>
                {state === 'full' ? C.register.fullTitle : C.register.closedTitle}
              </h3>
              <p style={{ fontSize: '14px', lineHeight: 1.8, margin: '0 0 24px' }}>{C.register.stateText}</p>
              <Button variant="outline" href={ROUTES.calendar}>{C.register.allEvents}</Button>
            </Card>
          )}
        </div>
      </Section>
    </div>
  );
}

function RegisterForm({ C, ev }) {
  const J = C.join;
  const R = C.register;
  const [sent, setSent] = React.useState(false);
  const [errors, setErrors] = React.useState({});
  const [submitting, setSubmitting] = React.useState(false);
  const [sendError, setSendError] = React.useState(null);
  const formRef = React.useRef(null);
  const successRef = React.useRef(null);
  const renderedAtRef = React.useRef(Date.now());

  React.useEffect(() => { if (sent && successRef.current) successRef.current.focus(); }, [sent]);

  const onSubmit = e => {
    e.preventDefault();
    if (submitting) return;
    const data = new FormData(e.currentTarget);
    const found = validateRegister(data, ev, J, R);
    setErrors(found);
    setSendError(null);
    if (Object.keys(found).length) {
      const el = formRef.current.elements[[...REGISTER_ORDER, 'phone'].find(k => found[k])];
      if (el && el.focus) el.focus();
      return;
    }
    setSubmitting(true);
    data.set('event_id', ev.id);
    data.set('mbs_rendered_at', String(renderedAtRef.current));
    window.MBS_SUBMIT_FORM(data, 'event').then(result => {
      setSubmitting(false);
      if (result.ok) setSent(true);
      else setSendError(R.problems[result.error] || J.sendError);
    });
  };

  const clear = name => () => setErrors(prev => (prev[name] ? { ...prev, [name]: undefined } : prev));
  const errorCount = Object.values(errors).filter(Boolean).length;

  if (sent) {
    return (
      <Card padding="40px" hover={false} style={{ textAlign: 'center' }}>
        <div ref={successRef} tabIndex={-1} role="status" className="mbs-status">
          <div style={{ color: 'var(--mbs-accent-text)', marginBottom: '14px' }}><Icon name="check" size="34px" /></div>
          <h2 style={{ fontFamily: 'var(--mbs-font-serif)', fontSize: '22px', margin: '0 0 8px' }}>{R.successTitle}</h2>
          <p style={{ fontSize: '14px', lineHeight: 1.8, maxWidth: '420px', margin: '0 auto 24px' }}>{R.successText}</p>
        </div>
        <Button variant="outline" href={ROUTES.calendar}>{R.allEvents}</Button>
      </Card>
    );
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate>
      {(errorCount > 0 || sendError) && (
        <div role="alert" className="mbs-reg-alert">
          <Icon name="close" size="17px" style={{ marginTop: '2px', flexShrink: 0 }} />
          <span>{sendError ? sendError : (errorCount === 1 ? J.errOne : `${errorCount} ${J.errMany}`)}</span>
        </div>
      )}

      {/* Honeypot, see JoinScreen.jsx and worker/src/lib/spam.js. */}
      <div aria-hidden="true" style={{ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0,0,0,0)' }}>
        <label htmlFor="mbs_hp_register">Leave this field empty</label>
        <input id="mbs_hp_register" type="text" name="mbs_hp_field" tabIndex={-1} autoComplete="off" />
      </div>

      {ev.access === 'members' && (
        <div style={{ marginBottom: '20px' }}>
          <FormNote tone="alt">{R.membersNote}<a href={ROUTES.join} style={{ color: 'inherit', textDecoration: 'underline' }}>{R.membersLink}</a></FormNote>
        </div>
      )}

      <Field label={R.f.membership} required error={errors.membership}>
        <Select name="membership" defaultValue="" onChange={clear('membership')}>
          <option value="">{R.ph.choose}</option>
          {R.membership.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </Select>
      </Field>

      <div className="mbs-form-row">
        <Field label={J.f.firstname} required error={errors.firstname}>
          <Input name="firstname" maxLength={100} autoComplete="given-name" placeholder={J.ph.firstname} onInput={clear('firstname')} />
        </Field>
        <Field label={J.f.lastname} required error={errors.lastname}>
          <Input name="lastname" maxLength={100} autoComplete="family-name" placeholder={J.ph.lastname} onInput={clear('lastname')} />
        </Field>
      </div>

      <div className="mbs-form-row">
        <Field label={J.f.email} required error={errors.email}>
          <Input type="email" name="email" maxLength={254} autoComplete="email" inputMode="email" placeholder={J.ph.email} onInput={clear('email')} />
        </Field>
        <Field label={R.f.phone} help={R.help.phone} error={errors.phone}>
          <Input type="tel" name="phone" maxLength={25} autoComplete="tel" inputMode="tel" placeholder={R.ph.phone} onInput={clear('phone')} />
        </Field>
      </div>

      <div className="mbs-form-row">
        <Field label={J.f.university} required error={errors.university}>
          <Select name="university" defaultValue="" onChange={clear('university')}>
            <option value="">{J.ph.university}</option>
            {C.universities.map(u => <option key={u}>{u}</option>)}
          </Select>
        </Field>
        <Field label={J.f.level} required error={errors.level}>
          <Select name="level" defaultValue="" onChange={clear('level')}>
            <option value="">{J.ph.level}</option>
            {J.levels.map(l => <option key={l}>{l}</option>)}
          </Select>
        </Field>
      </div>

      <div className="mbs-form-row">
        <Field label={J.f.studyprogram} required error={errors.studyprogram}>
          <Select name="studyprogram" defaultValue="" onChange={clear('studyprogram')}>
            <option value="">{J.ph.studyprogram}</option>
            {J.studyPrograms.map(g => (
              <optgroup key={g.group} label={g.group}>
                {g.items.map(s => <option key={s}>{s}</option>)}
              </optgroup>
            ))}
            <option>{J.studyProgramOther}</option>
          </Select>
        </Field>
        <Field label={R.f.semester} required error={errors.semester}>
          <Select name="semester" defaultValue="" onChange={clear('semester')}>
            <option value="">{R.ph.choose}</option>
            {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            <option value="13+">{R.semesterMore}</option>
            <option value="n/a">{R.semesterNone}</option>
          </Select>
        </Field>
      </div>

      <FormNote tone="alt">{R.note}</FormNote>

      {/* Information only: the legal basis is not consent, so nothing to tick. */}
      <p style={{ fontSize: '13px', lineHeight: 1.7, color: 'var(--mbs-secondary)', margin: '20px 0' }}>
        {J.privacy}<a href={ROUTES.datenschutz} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', textDecoration: 'underline' }}>{J.privacyLink}</a>{J.privacyEnd}
      </p>
      <Button variant="navy" block type="submit" disabled={submitting}>{submitting ? J.submitting : R.submit}</Button>
    </form>
  );
}

function RegisterScreen({ C }) {
  const R = C.register;
  const open = C.events.filter(e => window.MBS_EVENT_STATE(e) === 'open');
  const ev = C.events.find(e => e.id === REGISTER_EVENT_ID);

  /* After the shell's own title effect, which runs later in the same commit. */
  React.useEffect(() => {
    if (!ev) return;
    const t = setTimeout(() => { document.title = 'Isar Case Club, ' + ev.title; }, 0);
    return () => clearTimeout(t);
  }, [ev]);

  if (ev) return <EventPage C={C} ev={ev} state={window.MBS_EVENT_STATE(ev)} />;

  return (
    <div>
      <PageHeader height={220} title={C.title.register} subtitle={R.subtitle} />
      <Section tone="alt">
        {open.length ? (
          <div>
            <SectionHeading label={R.pickLabel} title={R.pickTitle} desc={REGISTER_EVENT_ID ? R.unknown : undefined}
              style={{ marginBottom: '32px' }} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {open.map(e => (
                <EventListItem key={e.id} day={e.day} month={e.month} title={e.title} tag={e.tag}
                  location={e.location} time={e.time}
                  status={e.access === 'members' ? C.ui.dialog.members : undefined}
                  onClick={() => { window.location.href = registerUrl(e.id); }}>{e.teaser}</EventListItem>
              ))}
            </div>
          </div>
        ) : (
          <div className="mbs-cal-empty">
            <span className="mbs-cal-empty-icon" aria-hidden="true"><Icon name="calendar" size="28px" /></span>
            <h2>{R.noneTitle}</h2>
            <p>{R.noneText}</p>
            <div className="mbs-cal-empty-actions">
              <Button variant="gold" href="#newsletter">{C.calendarPage.notifyBtn}</Button>
              <Button variant="outline" href={ROUTES.calendar}>{R.allEvents}</Button>
            </div>
          </div>
        )}
      </Section>
    </div>
  );
}
Object.assign(window, { RegisterScreen });
