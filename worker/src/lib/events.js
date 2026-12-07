import EVENTS from '../events.js';

// The event list is the only source for anything about an event that ends up
// in the Sheet or in an email. The form sends just the event's id, so nobody
// can use it to put their own text into mail sent from our domain.
export function findEvent(id) {
  return EVENTS.find(e => e.id === String(id || '').trim()) || null;
}

// Why this registration can't be accepted, or null if it can. The open/full/
// closed rules match window.MBS_EVENT_STATE in ../../../screens/data.js.
export function registrationProblem(event, membership) {
  if (!event) return 'event_unknown';
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Berlin' });
  if (event.iso < today) return 'event_closed';
  if (event.registration === 'full') return 'event_full';
  if (event.registration !== 'open') return 'event_closed';
  if (event.access === 'members' && membership !== 'Mitglied') return 'event_members_only';
  return null;
}

export function formatEventDate(iso, lang) {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB',
    { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
