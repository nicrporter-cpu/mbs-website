// Deletes form data once the privacy notice (MBS_LEGAL_DATENSCHUTZ in
// ../../screens/data.js) says it must be gone. Runs from the cron trigger in
// wrangler.toml; see README "Retention".
//
// - Event registrations: "spätestens 6 Monate nach der Veranstaltung".
//   Rows in the Events tab whose "Event-Datum" is EVENT_RETENTION_DAYS or more
//   days in the past.
// - Contact form: "spätestens 12 Monate nach dem letzten Kontakt". Rows in the
//   Contact tab whose timestamp (column A) is CONTACT_RETENTION_DAYS or more
//   days old. The form is the first contact, so this is never later than the
//   promise.
// - Membership applications: "spätestens 6 Monate nach Abschluss des
//   Auswahlverfahrens" (if no membership results). R2 files under join/ that
//   were uploaded JOIN_FILE_RETENTION_DAYS or more days ago, for every
//   applicant: the Sheet doesn't say who was accepted. Join rows are not
//   deleted here (no status column); that stays a manual step.
//
// Defaults: 6 calendar months are 181 to 184 days. 181 is the shortest, so a
// row is never deleted after the 6-month mark. 12 months are 365 or 366 days.
//
// Nothing happens unless RETENTION_ENABLED is exactly "true". Anything but
// RETENTION_DRY_RUN = "false" is a dry run: everything is read and counted,
// nothing is deleted. Each run logs one line with counts only.

import { sheetsToken, getTab, getRows, deleteRows, SheetsError } from './lib/sheets.js';
import { LOG_EVENTS, logEvent } from './lib/log.js';

export const DEFAULT_DAYS = {
  EVENT_RETENTION_DAYS: 181,
  CONTACT_RETENTION_DAYS: 365,
  JOIN_FILE_RETENTION_DAYS: 181
};

// A guard against typos such as "1" or "18". Not a legal value.
const MIN_DAYS = 30;
const MAX_DAYS = 3650;
const DAY_MS = 86_400_000;
const SERIAL_EPOCH = 25569; // Sheets serial number of 1970-01-01
const JOIN_PREFIX = 'join/';
const R2_DELETE_BATCH = 1000; // most keys one R2 delete() accepts

class RetentionError extends Error {
  constructor(code) {
    super(code);
    this.name = 'RetentionError';
  }
}

export function retentionDays(env, name) {
  const raw = env[name];
  if (raw === undefined || raw === null || String(raw).trim() === '') return DEFAULT_DAYS[name];
  const text = String(raw).trim();
  const n = Number(text);
  if (!/^\d+$/.test(text) || n < MIN_DAYS || n > MAX_DAYS) throw new RetentionError(`invalid_${name.toLowerCase()}`);
  return n;
}

// The wall-clock time in Munich at `date`, as milliseconds since 1970 read as
// UTC. Sheet timestamps are written in Munich time (lib/time.js munichTime),
// so both sides of a comparison use the same clock.
export function munichWallClock(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }).formatToParts(date);
  const get = type => Number(parts.find(p => p.type === type).value);
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
}

function utcMs(y, mo, d, h = 0, mi = 0, s = 0) {
  const ms = Date.UTC(y, mo - 1, d, h, mi, s);
  const back = new Date(ms);
  // Date.UTC rolls 2026-02-31 over to March; such a cell is not a date.
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d || h > 23 || mi > 59 || s > 59) return null;
  return ms;
}

// A cell as wall-clock milliseconds, or null if it isn't a date. Accepts a
// Sheets serial number, "YYYY-MM-DD[ HH:MM[:SS]]" and "DD.MM.YYYY[ HH:MM[:SS]]".
export function cellToWallClock(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 36526 || value > 109574) return null; // 2000-01-01 .. 2199-12-31
    return Math.round((value - SERIAL_EPOCH) * DAY_MS);
  }
  if (typeof value !== 'string') return null;
  const text = value.trim();
  let m = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (m) return utcMs(+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  m = text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?: (\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (m) return utcMs(+m[3], +m[2], +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  return null;
}

// Which data rows (0-based; row 0 is the header and never chosen) are due.
// isDue(wallClockMs) decides per row; rows without a readable date are kept.
function dueRows(rows, column, isDue) {
  const due = [];
  let kept = 0;
  let undated = 0;
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i] || [];
    if (row.every(cell => cell === '' || cell == null)) continue; // empty row
    const when = cellToWallClock(row[column]);
    if (when === null) undated++;
    else if (isDue(when)) due.push(i);
    else kept++;
  }
  return { due, kept, undated };
}

async function pruneTab({ token, spreadsheetId, tab, findColumn, isDue, dryRun }) {
  if (!spreadsheetId) throw new RetentionError('not_configured');
  const accessToken = await token();
  const tabInfo = await getTab(accessToken, spreadsheetId, tab);
  const rows = await getRows(accessToken, spreadsheetId, tab);
  const column = findColumn(rows[0] || []);
  const { due, kept, undated } = dueRows(rows, column, isDue);
  if (!dryRun && due.length) {
    // Rows are deleted by position. If someone sorted, inserted or deleted
    // rows since the first read, those positions now hold other rows: read
    // again and delete nothing unless the tab is unchanged.
    const again = await getRows(accessToken, spreadsheetId, tab);
    if (JSON.stringify(again) !== JSON.stringify(rows)) throw new RetentionError('rows_changed');
    await deleteRows(accessToken, spreadsheetId, tabInfo, due);
  }
  return { due: due.length, deleted: dryRun ? 0 : due.length, kept, undated };
}

// The Munich calendar day of a wall-clock time, as days since 1970-01-01.
// Periods count whole days, so a daily run at any hour deletes on the day the
// period ends, never a day later.
const dayOf = wallClockMs => Math.floor(wallClockMs / DAY_MS);

export async function pruneEvents(env, { now, dryRun, token }) {
  const days = retentionDays(env, 'EVENT_RETENTION_DAYS');
  const today = dayOf(munichWallClock(now));
  return pruneTab({
    token, dryRun, spreadsheetId: env.EVENTS_SPREADSHEET_ID, tab: 'Events',
    findColumn: header => {
      const i = header.findIndex(h => String(h).trim() === 'Event-Datum');
      if (i < 0) throw new RetentionError('header_missing');
      return i;
    },
    isDue: when => today - dayOf(when) >= days
  });
}

export async function pruneContact(env, { now, dryRun, token }) {
  const days = retentionDays(env, 'CONTACT_RETENTION_DAYS');
  const today = dayOf(munichWallClock(now));
  return pruneTab({
    token, dryRun, spreadsheetId: env.SPREADSHEET_ID, tab: 'Contact',
    findColumn: () => 0,
    isDue: when => today - dayOf(when) >= days
  });
}

export async function pruneJoinFiles(env, { now, dryRun }) {
  const days = retentionDays(env, 'JOIN_FILE_RETENTION_DAYS');
  if (!env.UPLOADS) throw new RetentionError('not_configured');
  const today = dayOf(munichWallClock(now));

  // List everything first, then delete, so deleting can't disturb paging.
  const due = [];
  let kept = 0;
  let undated = 0;
  let cursor;
  do {
    const page = await env.UPLOADS.list({ prefix: JOIN_PREFIX, cursor, limit: 1000 });
    for (const object of page.objects) {
      const uploaded = object.uploaded instanceof Date ? object.uploaded : null;
      if (!uploaded || !Number.isFinite(uploaded.getTime())) undated++;
      else if (today - dayOf(munichWallClock(uploaded)) >= days) due.push(object.key);
      else kept++;
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);

  let deleted = 0;
  if (!dryRun) {
    for (let i = 0; i < due.length; i += R2_DELETE_BATCH) {
      const batch = due.slice(i, i + R2_DELETE_BATCH);
      await env.UPLOADS.delete(batch);
      deleted += batch.length;
    }
  }
  return { due: due.length, deleted, kept, undated };
}

// A fixed code for our own errors (plus the HTTP status for a Sheets call),
// otherwise the error class in lower case. Never the text of an unknown
// error, which could quote data.
function errorInfo(e) {
  if (e instanceof SheetsError) return Number.isInteger(e.status) ? { error: e.code, status: e.status } : { error: e.code };
  if (e instanceof RetentionError) return { error: e.message };
  const name = String((e && e.name) || 'error').toLowerCase();
  return { error: /^[a-z0-9_]{1,40}$/.test(name) ? name : 'error' };
}

// One retention run. Returns the summary that was logged.
export async function runRetention(env, { now = new Date() } = {}) {
  if (String(env.RETENTION_ENABLED || '').trim() !== 'true') {
    const summary = { mode: 'disabled' };
    logEvent(LOG_EVENTS.RETENTION_RUN, summary);
    return summary;
  }
  const dryRun = String(env.RETENTION_DRY_RUN || '').trim() !== 'false';

  // One Google token for both Sheets parts, fetched only when first needed.
  let tokenPromise;
  const token = () => {
    tokenPromise ||= sheetsToken(env).catch(() => { throw new RetentionError('google_token_failed'); });
    return tokenPromise;
  };

  const summary = { mode: dryRun ? 'dry-run' : 'delete' };
  const parts = {
    events: () => pruneEvents(env, { now, dryRun, token }),
    contact: () => pruneContact(env, { now, dryRun, token }),
    joinFiles: () => pruneJoinFiles(env, { now, dryRun })
  };
  // Each part on its own: an error stops that part only.
  for (const [name, run] of Object.entries(parts)) {
    try {
      summary[name] = await run();
    } catch (e) {
      summary[name] = errorInfo(e);
    }
  }
  const failed = Object.values(summary).some(v => v && v.error);
  logEvent(failed ? LOG_EVENTS.RETENTION_FAILED : LOG_EVENTS.RETENTION_RUN, summary);
  return summary;
}

export function handleScheduled(controller, env, ctx) {
  const now = controller && controller.scheduledTime ? new Date(controller.scheduledTime) : new Date();
  ctx.waitUntil(runRetention(env, { now }).catch(e => logEvent(LOG_EVENTS.RETENTION_FAILED, { code: errorInfo(e).error })));
}
