// Builds the .ics calendar file attached to the "place confirmed" email.
// Everything in it comes from the event list. The output must be identical on
// every call for the same event: a retried send with the same idempotency key
// is only recognised by Resend if its content hasn't changed. That's why
// DTSTAMP is derived from the event instead of the current time.

// "2027-01-20" + "18:30" in Munich -> Date. Works across summer/winter time.
export function munichToUtc(iso, hhmm) {
  const wanted = Date.parse(`${iso}T${hhmm}:00Z`);
  const offsetAt = ms => {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Berlin', hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
    }).formatToParts(new Date(ms));
    const get = type => parts.find(p => p.type === type).value;
    return Date.parse(`${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:00Z`) - ms;
  };
  const guess = wanted - offsetAt(wanted);
  return new Date(wanted - offsetAt(guess));
}

const stamp = date => date.toISOString().replace(/[-:]|\.\d{3}/g, '');
const escapeText = text => text.replace(/[\;,]/g, c => `\\${c}`);

// Lines may be at most 75 bytes; longer ones continue after CRLF + space.
function fold(line) {
  const size = text => new TextEncoder().encode(text).length;
  const lines = [];
  let current = '';
  for (const char of line) {
    if (size(current + char) > 75) {
      lines.push(current);
      current = ' ';
    }
    current += char;
  }
  return [...lines, current].join('\r\n');
}

// Returns a Resend attachment: { filename, content (base64), content_type }.
export function calendarAttachment(event, lang) {
  const [start, end] = event.time.split('–').map(time => munichToUtc(event.iso, time));
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Munich Business Society//Events//EN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.id}@munich-business-society.com`,
    `DTSTAMP:${stamp(start)}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${escapeText(event[lang].title)}`,
    `LOCATION:${escapeText(event.location)}`,
    `URL:https://munich-business-society.com/calendar/?event=${event.id}`,
    'END:VEVENT',
    'END:VCALENDAR'
  ].map(fold).join('\r\n') + '\r\n';

  let binary = '';
  for (const byte of new TextEncoder().encode(ics)) binary += String.fromCharCode(byte);
  return { filename: `${event.id}.ics`, content: btoa(binary), content_type: 'text/calendar; charset=utf-8' };
}
