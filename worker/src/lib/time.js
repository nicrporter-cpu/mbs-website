// Munich local time (CET/CEST), not UTC: readable at a glance in the Sheet
// and recognised by Google Sheets as a date/time value.

function munichParts(ms) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false
  }).formatToParts(new Date(ms));
  const get = type => parts.find(p => p.type === type).value;
  // Some runtimes write midnight as 24.
  return {
    year: get('year'), month: get('month'), day: get('day'),
    hour: get('hour') === '24' ? '00' : get('hour'), minute: get('minute'), second: get('second')
  };
}

// "2026-12-15 10:30:00" in Munich time.
export function munichTime(ms = Date.now()) {
  const p = munichParts(ms);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

// Google Sheets keeps a date/time as a serial number: days since 1899-12-30,
// counted in wall-clock time. Whole seconds, like the text written above.
function serialFromWallClock(y, mo, d, h, mi, s) {
  return Date.UTC(y, mo - 1, d, h, mi, s) / 86_400_000 + 25_569;
}

export function munichSerial(ms) {
  const p = munichParts(ms);
  return serialFromWallClock(+p.year, +p.month, +p.day, +p.hour, +p.minute, +p.second);
}

// A date cell read back from the Sheet: a serial number if Sheets turned the
// text into a date, or the text itself if it did not. Anything else is null.
export function cellSerial(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const m = /^\s*'?(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?\s*$/.exec(String(value ?? ''));
  if (!m) return null;
  return serialFromWallClock(+m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] || 0));
}
