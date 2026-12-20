const { Button, Badge, Card, SectionHeading, StatTile, Avatar, Icon,
  Field, Input, Select, Textarea, Checkbox, FormNote,
  SiteHeader, SiteFooter, Hero, PageHeader, PrincipleCard, StepCard, EventCard,
  EventListItem, MemberCard, ProfileCard, FaqItem, Timeline, DataTable, Modal,
  Section } = window.MBSDesignSystem_f206f7;

/* Munich's date as YYYY-MM-DD, whatever the visitor's time zone (same rule as
   window.MBS_EVENT_STATE). */
const munichToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Berlin' });
const daysUntil = iso => Math.round((new Date(iso + 'T00:00:00Z') - new Date(munichToday() + 'T00:00:00Z')) / 86400000);
const eventUrl = id => ROUTES.register + '?for=' + encodeURIComponent(id);

function MonthCalendar({ events, weekdays, prevLabel, nextLabel, emptyLabel, todayLabel, locale, onSelect }) {
  const dated = React.useMemo(() => events
    .filter(e => e.iso)
    .map(e => ({ ...e, date: new Date(e.iso + 'T00:00:00') }))
    .sort((a, b) => a.date - b.date), [events]);

  const today = munichToday();

  /* Open on the month of the next event; with none ahead, on this month. */
  const [viewDate, setViewDate] = React.useState(() => {
    const next = dated.find(e => e.iso >= today);
    const base = next ? next.date : new Date(today + 'T00:00:00');
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();

  const byDay = {};
  const monthEvents = dated.filter(e => e.date.getFullYear() === year && e.date.getMonth() === month);
  monthEvents.forEach(e => { byDay[e.date.getDate()] = e; });

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const leadingBlanks = (new Date(year, month, 1).getDay() + 6) % 7;

  const cells = [];
  for (let i = 0; i < leadingBlanks; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const monthLabel = viewDate.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  const goPrev = () => setViewDate(new Date(year, month - 1, 1));
  const goNext = () => setViewDate(new Date(year, month + 1, 1));

  return (
    <div className="mbs-calendar">
      <div className="mbs-calendar-head">
        <button type="button" className="mbs-calendar-nav" onClick={goPrev} aria-label={prevLabel}>
          <Icon name="chevronLeft" size="18px" />
        </button>
        <span className="mbs-calendar-month" aria-live="polite">{monthLabel}</span>
        <button type="button" className="mbs-calendar-nav" onClick={goNext} aria-label={nextLabel}>
          <Icon name="chevronRight" size="18px" />
        </button>
      </div>

      <div className="mbs-calendar-weekdays" aria-hidden="true">
        {weekdays.map(w => <span key={w}>{w}</span>)}
      </div>

      <div className="mbs-calendar-grid">
        {cells.map((d, i) => {
          if (d === null) return <span key={'b' + i} className="mbs-calendar-cell is-blank" aria-hidden="true" />;
          const ev = byDay[d];
          const iso = year + '-' + String(month + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
          const isToday = iso === today;
          const cls = 'mbs-calendar-cell' + (isToday ? ' is-today' : '') + (ev && iso < today ? ' is-past' : '');
          if (!ev) return <span key={d} className={cls} aria-current={isToday ? 'date' : undefined}
            title={isToday ? todayLabel : undefined}>{d}</span>;
          return (
            <button key={d} type="button" className={cls + ' has-event'} aria-current={isToday ? 'date' : undefined}
              onClick={() => onSelect(ev.id)} aria-label={d + ' ' + monthLabel + ', ' + ev.title}>
              <span>{d}</span>
              <span className="mbs-calendar-dot" aria-hidden="true" />
            </button>
          );
        })}
      </div>

      {monthEvents.length === 0 && <p className="mbs-calendar-empty">{emptyLabel}</p>}
    </div>
  );
}

/* The next event beside the calendar: the one thing most visitors came for. */
function NextEvent({ C, ev, openEvent }) {
  const E = C.calendarPage;
  const n = daysUntil(ev.iso);
  return (
    <article className="mbs-next" data-on-navy="">
      <div className="mbs-next-top">
        <span className="mbs-next-label">{E.nextLabel}</span>
        <span className="mbs-next-count">{E.inDays(n)}</span>
      </div>
      <div className="mbs-next-head">
        <div className="mbs-next-date" aria-hidden="true">
          <span className="mbs-next-day mbs-tabular">{ev.day}</span>
          <span className="mbs-next-month">{ev.month}</span>
        </div>
        <div>
          <div className="mbs-next-badges">
            {ev.tag && <Badge variant="gold">{ev.tag}</Badge>}
            {ev.access === 'members' && <Badge variant="gold">{C.ui.dialog.members}</Badge>}
          </div>
          <h3><a href={eventUrl(ev.id)}>{ev.title}</a></h3>
          {ev.subtitle && <p className="mbs-next-sub">{ev.subtitle}</p>}
        </div>
      </div>
      <p className="mbs-next-teaser">{ev.teaser}</p>
      <ul className="mbs-next-meta">
        <li><Icon name="calendar" size="15px" />{ev.weekday}, {ev.date}</li>
        <li><Icon name="clock" size="15px" />{ev.time}</li>
        <li><Icon name="pin" size="15px" />{ev.location}</li>
      </ul>
      <div className="mbs-next-actions">
        <Button variant="gold" href={eventUrl(ev.id)}>{window.MBS_EVENT_STATE(ev) === 'open' ? E.details : E.detailsOnly}</Button>
        <Button variant="onNavy" onClick={() => openEvent(ev.id)}>{E.quick}</Button>
      </div>
    </article>
  );
}

function CalendarScreen({ C, openEvent }) {
  const E = C.calendarPage;
  const today = munichToday();
  const upcoming = C.events.filter(e => e.iso >= today);
  const past = C.events.filter(e => e.iso < today).reverse();
  const next = upcoming[0];
  const later = upcoming.slice(1);
  const row = e => (
    <EventListItem key={e.id} day={e.day} month={e.month} title={e.title} tag={e.tag}
      location={e.location} time={e.time} status={C.ui.dialog[window.MBS_EVENT_STATE(e)]}
      onClick={() => openEvent(e.id)}>{e.teaser}</EventListItem>
  );

  return (
    <div>
      <PageHeader title={C.title.calendar} subtitle={E.subtitle} />

      {C.events.length ? (
        <>
          <Section>
            <SectionHeading title={E.title} style={{ marginBottom: '8px' }} />
            <div className="mbs-cal-layout">
              <MonthCalendar events={C.events} weekdays={E.weekdays} prevLabel={E.prevMonth}
                nextLabel={E.nextMonth} emptyLabel={E.noEvents} todayLabel={E.today} locale={C.locale}
                onSelect={openEvent} />
              {next ? <NextEvent C={C} ev={next} openEvent={openEvent} /> : (
                <div className="mbs-cal-empty mbs-cal-empty--side">
                  <h2>{E.emptyTitle}</h2>
                  <p>{E.emptyText}</p>
                  <div className="mbs-cal-empty-actions">
                    <Button variant="gold" href="#newsletter">{E.notifyBtn}</Button>
                  </div>
                </div>
              )}
            </div>
          </Section>

          {(later.length > 0 || past.length > 0) && (
            <Section tone="alt">
              {later.length > 0 && <>
                <SectionHeading title={E.moreTitle} style={{ marginBottom: '8px' }} />
                <div data-stagger style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: past.length ? '56px' : 0 }}>
                  {later.map(row)}
                </div>
              </>}
              {past.length > 0 && <>
                <SectionHeading title={E.pastLabel} style={{ marginBottom: '8px' }} />
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>{past.map(row)}</div>
              </>}
            </Section>
          )}
        </>
      ) : (
        /* Before the first event is announced: one honest block, not an empty
           month grid followed by a second "nothing yet". */
        <Section>
          <div className="mbs-cal-empty" data-reveal>
            <span className="mbs-cal-empty-icon" aria-hidden="true"><Icon name="calendar" size="28px" /></span>
            <h2>{E.emptyTitle}</h2>
            <p>{E.emptyText}</p>
            <div className="mbs-cal-empty-actions">
              <Button variant="gold" href="#newsletter">{E.notifyBtn}</Button>
              <Button variant="outline" href={ROUTES.contact}>{E.contactBtn}</Button>
            </div>
          </div>
        </Section>
      )}
    </div>
  );
}
Object.assign(window, { CalendarScreen });
