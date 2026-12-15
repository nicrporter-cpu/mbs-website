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

function RegisterEventSummary({ C, ev, showChange }) {
  const R = C.register;
  const meta = { display: 'inline-flex', alignItems: 'center', gap: '8px' };
  return (
    <div data-on-navy="" className="mbs-reg-summary">
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
        {ev.tag && <Badge variant="gold">{ev.tag}</Badge>}
        {ev.access === 'members' && <Badge variant="gold">{C.ui.dialog.members}</Badge>}
      </div>
      <h2>{ev.title}</h2>
      <div className="mbs-reg-meta">
        <span style={meta}><Icon name="calendar" size="15px" />{ev.date}</span>
        <span style={meta}><Icon name="clock" size="15px" />{ev.time}</span>
        <span style={meta}><Icon name="pin" size="15px" />{ev.location}</span>
      </div>
      {showChange && <a href={ROUTES.register}>{R.change}</a>}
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
        <div ref={successRef} tabIndex={-1} role="status" style={{ outline: 'none' }}>
          <div style={{ color: 'var(--mbs-gold-text)', marginBottom: '14px' }}><Icon name="check" size="34px" /></div>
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
      <p style={{ fontSize: '13px', lineHeight: 1.7, color: 'var(--mbs-gray)', margin: '20px 0' }}>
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
  const state = ev && window.MBS_EVENT_STATE(ev);

  return (
    <div>
      <PageHeader height={220} title={C.title.register} subtitle={R.subtitle} />
      <Section tone="alt">
        {ev ? (
          <div style={{ maxWidth: 'var(--mbs-form-max)', margin: '0 auto' }}>
            <RegisterEventSummary C={C} ev={ev} showChange={open.some(e => e.id !== ev.id)} />
            {state === 'open' ? <RegisterForm C={C} ev={ev} /> : (
              <Card padding="40px" hover={false} style={{ textAlign: 'center' }}>
                <h2 style={{ fontFamily: 'var(--mbs-font-serif)', fontSize: '22px', margin: '0 0 8px' }}>
                  {state === 'full' ? R.fullTitle : R.closedTitle}
                </h2>
                <p style={{ fontSize: '14px', lineHeight: 1.8, margin: '0 0 24px' }}>{R.stateText}</p>
                <Button variant="outline" href={ROUTES.calendar}>{R.allEvents}</Button>
              </Card>
            )}
          </div>
        ) : open.length ? (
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
