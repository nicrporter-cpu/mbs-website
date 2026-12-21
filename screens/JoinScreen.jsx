const { Button, Badge, Card, SectionHeading, StatTile, Avatar, Icon,
  Field, Input, Select, Textarea, Checkbox, FormNote,
  SiteHeader, SiteFooter, Hero, PageHeader, PrincipleCard, StepCard, EventCard,
  EventListItem, MemberCard, ProfileCard, FaqItem, Timeline, DataTable, Modal,
  Section } = window.MBSDesignSystem_f206f7;

const JOIN_ORDER = ['firstname', 'lastname', 'email', 'university', 'level', 'studyprogram', 'language', 'motivation', 'interests', 'cv', 'enrollment'];

function validateJoin(data, J) {
  const errors = {};
  Object.keys(J.required).forEach(k => {
    const value = data.get(k);
    // An empty file input still yields a File (size 0), so check its size.
    const filled = value instanceof File ? value.size > 0 : String(value || '').trim();
    if (!filled) errors[k] = J.required[k];
  });
  const email = String(data.get('email') || '').trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errors.email = J.errEmail;
  return errors;
}

function JoinScreen({ C }) {
  const J = C.join;
  const [sent, setSent] = React.useState(false);
  const [errors, setErrors] = React.useState({});
  const [submitting, setSubmitting] = React.useState(false);
  const [sendError, setSendError] = React.useState(false);
  const formRef = React.useRef(null);
  const successRef = React.useRef(null);
  const renderedAtRef = React.useRef(Date.now());

  React.useEffect(() => { if (sent && successRef.current) successRef.current.focus(); }, [sent]);

  const onSubmit = e => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const found = validateJoin(data, J);
    setErrors(found);
    if (Object.keys(found).length) {
      const first = JOIN_ORDER.find(k => found[k]);
      const el = formRef.current && formRef.current.elements[first];
      if (el && el.focus) el.focus();
      return;
    }
    setSendError(false);
    setSubmitting(true);
    data.set('mbs_rendered_at', String(renderedAtRef.current));
    window.MBS_SUBMIT_FORM(data, 'join').then(result => {
      setSubmitting(false);
      if (result.ok) return setSent(true);
      if (result.error === 'rate_limited') return setSendError(J.rateLimited);
      // The Worker checks what each upload really is (worker/src/lib/validate.js).
      const fileErrors = {};
      ['cv', 'enrollment'].forEach(k => {
        const code = result.errors && result.errors[k];
        if (code) fileErrors[k] = code === 'too_large' ? J.fileErrors.too_large : J.fileErrors[k];
      });
      if (Object.keys(fileErrors).length) {
        setErrors(fileErrors);
        const el = formRef.current && formRef.current.elements[fileErrors.cv ? 'cv' : 'enrollment'];
        if (el && el.focus) el.focus();
        return;
      }
      setSendError(J.sendError);
    });
  };

  const clear = name => () => setErrors(prev => (prev[name] ? { ...prev, [name]: undefined } : prev));
  const errorCount = Object.values(errors).filter(Boolean).length;

  return (
    <div>
      <PageHeader height={220} title={C.title.join} subtitle={J.subtitle} />
      <Section tone="alt">
        <div data-reveal style={{ maxWidth: 'var(--mbs-form-max)', margin: '0 auto' }}>
          {sent ? (
            <Card padding="40px" hover={false} style={{ textAlign: 'center' }}>
              <div ref={successRef} tabIndex={-1} role="status" className="mbs-status">
                <div style={{ color: 'var(--mbs-accent-text)', marginBottom: '14px' }}><Icon name="check" size="34px" /></div>
                <h2 style={{ fontFamily: 'var(--mbs-font-serif)', fontSize: '22px', margin: '0 0 8px' }}>{J.successTitle}</h2>
                <p style={{ fontSize: '14px', lineHeight: 1.8, maxWidth: '420px', margin: '0 auto 24px' }}>
                  {J.successA}
                </p>
              </div>
              <Button variant="outline" onClick={() => { setSent(false); setErrors({}); }}>{J.another}</Button>
            </Card>
          ) : (
            <form ref={formRef} onSubmit={onSubmit} noValidate>
              {(errorCount > 0 || sendError) && (
                <div role="alert" style={{
                  display: 'flex', alignItems: 'flex-start', gap: '10px', marginBottom: '24px',
                  padding: '14px 18px', borderRadius: 'var(--mbs-r-sm)',
                  background: 'var(--mbs-danger-bg)', color: 'var(--mbs-danger)',
                  fontSize: 'var(--mbs-fs-body-sm)', lineHeight: 1.6
                }}>
                  <Icon name="close" size="17px" style={{ marginTop: '2px' }} />
                  <span>{sendError ? sendError : (errorCount === 1 ? J.errOne : `${errorCount} ${J.errMany}`)}</span>
                </div>
              )}

              {/* Honeypot — real bots fill every input they can find; real visitors
                  never see this one. Left non-empty, the Worker silently discards
                  the submission. See worker/src/lib/spam.js. */}
              <div aria-hidden="true" style={{ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0,0,0,0)' }}>
                <label htmlFor="mbs_hp_join">Leave this field empty</label>
                <input id="mbs_hp_join" type="text" name="mbs_hp_field" tabIndex={-1} autoComplete="off" />
              </div>

              <div className="mbs-form-row">
                <Field label={J.f.firstname} required error={errors.firstname}>
                  <Input name="firstname" maxLength={100} autoComplete="given-name" placeholder={J.ph.firstname} onInput={clear('firstname')} />
                </Field>
                <Field label={J.f.lastname} required error={errors.lastname}>
                  <Input name="lastname" maxLength={100} autoComplete="family-name" placeholder={J.ph.lastname} onInput={clear('lastname')} />
                </Field>
              </div>

              <Field label={J.f.email} required error={errors.email}>
                <Input type="email" name="email" maxLength={254} autoComplete="email" inputMode="email" placeholder={J.ph.email} onInput={clear('email')} />
              </Field>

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
                <Field label={J.f.language} required error={errors.language}>
                  <Select name="language" defaultValue="" onChange={clear('language')}>
                    <option value="">{J.ph.language}</option>
                    {J.languages.map(l => <option key={l}>{l}</option>)}
                  </Select>
                </Field>
              </div>

              <Field label={J.f.motivation} required error={errors.motivation}>
                <Textarea name="motivation" maxLength={4000} placeholder={J.ph.motivation} onInput={clear('motivation')} />
              </Field>

              <Field label={J.f.interests} required error={errors.interests}>
                <Textarea name="interests" maxLength={4000} placeholder={J.ph.interests} onInput={clear('interests')} />
              </Field>

              <div className="mbs-form-row">
                <Field label={J.f.cv} help={J.help.cv} required error={errors.cv}>
                  <Input type="file" name="cv" accept=".pdf,application/pdf" onChange={clear('cv')} />
                </Field>
                <Field label={J.f.enrollment} help={J.help.enrollment} required error={errors.enrollment}>
                  <Input type="file" name="enrollment" accept=".pdf,.jpg,.jpeg,.png" onChange={clear('enrollment')} />
                </Field>
              </div>

              <FormNote tone="alt">{J.note}</FormNote>

              {/* Information only: the legal basis is not consent, so nothing to tick. */}
              <p style={{ fontSize: '13px', lineHeight: 1.7, color: 'var(--mbs-secondary)', margin: '20px 0' }}>
                {J.privacy}<a href={ROUTES.datenschutz} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', textDecoration: 'underline' }}>{J.privacyLink}</a>{J.privacyEnd}
              </p>
              <Button variant="navy" block type="submit" disabled={submitting}>{submitting ? J.submitting : J.submit}</Button>
            </form>
          )}
        </div>
      </Section>

      <Section tone="alt">
        <div data-reveal style={{ maxWidth: 'var(--mbs-prose-max)' }}>
          <SectionHeading label={J.faqLabel} title={J.faqTitle} style={{ marginBottom: '32px' }} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }} data-stagger>
            {J.faqItems.map(item => (
              <FaqItem key={item.q} question={item.q}>{item.a}</FaqItem>
            ))}
          </div>
        </div>
      </Section>
    </div>
  );
}
Object.assign(window, { JoinScreen });
