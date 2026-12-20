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

// A date in the block list, which people also fill in by hand. Besides what
// cellSerial() reads, it takes DD.MM.YYYY with or without a time, and
// YYYY-MM-DD without one. A date without a time counts as the end of that day,
// so every link signed on that day is covered. Anything else is null.
export function blockListSerial(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    // A whole number is a date Sheets parsed from text typed without a time.
    return Number.isInteger(value) ? value + 86_399 / 86_400 : value;
  }
  const text = String(value ?? '').trim().replace(/^'/, '');
  const iso = cellSerial(text);
  if (iso !== null) return iso;
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (m) return validDate(+m[1], +m[2], +m[3]) ? serialFromWallClock(+m[1], +m[2], +m[3], 23, 59, 59) : null;
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(text);
  if (!m || !validDate(+m[3], +m[2], +m[1])) return null;
  if (m[4] === undefined) return serialFromWallClock(+m[3], +m[2], +m[1], 23, 59, 59);
  if (+m[4] > 23 || +m[5] > 59 || +(m[6] || 0) > 59) return null;
  return serialFromWallClock(+m[3], +m[2], +m[1], +m[4], +m[5], +(m[6] || 0));
}

function validDate(y, mo, d) {
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

// A date cell read back from the Sheet: a serial number if Sheets turned the
// text into a date, or the text itself if it did not. Anything else is null.
export function cellSerial(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const m = /^\s*'?(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?\s*$/.exec(String(value ?? ''));
  if (!m) return null;
  return serialFromWallClock(+m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] || 0));
}
