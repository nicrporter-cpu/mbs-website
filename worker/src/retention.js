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
// - Membership applications: "Kommt keine Mitgliedschaft zustande, löschen wir
//   Ihre Angaben und hochgeladenen Dateien spätestens 6 Monate nach Abschluss
//   des Auswahlverfahrens." The board writes the decision into two columns of
//   the Join tab: "Status" ("aufgenommen" or "abgelehnt") and "Entschieden am"
//   (the date of the decision). Rows with "abgelehnt" whose decision date is
//   JOIN_FILE_RETENTION_DAYS or more days ago are deleted, with the R2 files
//   of that application. Accepted rows and rows without a decision are never
//   deleted, nor are their files (board decision of 16 Dec 2026).
// - R2 files under join/ that no Join row refers to (left over from a
//   submission whose row was never written, or whose row a person deleted)
//   are deleted JOIN_FILE_RETENTION_DAYS after their upload. If the Join part
//   fails in any way, no file is deleted at all.
// - Newsletter block list (tab Newsletter-Abmeldungen): rows whose date in
//   column A is BLOCKLIST_RETENTION_DAYS or more days old (board decision of
//   16 Dec 2026), unless the address hash is still in the Newsletter tab.
//
// Defaults: 6 calendar months are 181 to 184 days. 181 is the shortest, so a
// row is never deleted after the 6-month mark. 12 months are 365 or 366 days.
//
// Nothing happens unless RETENTION_ENABLED is exactly "true". Anything but
// RETENTION_DRY_RUN = "false" is a dry run: everything is read and counted,
// nothing is deleted. Each run logs one line with counts only.

import { sheetsToken, getTab, getRows, deleteRows, SheetsError } from './lib/sheets.js';
import { blockListSerial } from './lib/time.js';
import { NEWSLETTER_TAB, BLOCK_TAB } from './lib/newsletter.js';
import { LOG_EVENTS, logEvent } from './lib/log.js';
import { pruneEmailBudget } from './lib/budget.js';

export const DEFAULT_DAYS = {
  EVENT_RETENTION_DAYS: 181,
  CONTACT_RETENTION_DAYS: 365,
  JOIN_FILE_RETENTION_DAYS: 181,
  BLOCKLIST_RETENTION_DAYS: 365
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

const isEmptyRow = row => row.every(cell => cell === '' || cell == null);

// Which data rows (0-based; row 0 is the header and never chosen) are due.
// isDue(wallClockMs) decides per row; rows without a readable date are kept.
function dueRows(rows, column, isDue) {
  const due = [];
  let kept = 0;
  let undated = 0;
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i] || [];
    if (isEmptyRow(row)) continue;
    const when = cellToWallClock(row[column]);
    if (when === null) undated++;
    else if (isDue(when)) due.push(i);
    else kept++;
  }
  return { due, counts: { kept, undated } };
}

// Reads a tab, lets plan(rows) choose the rows to delete, and deletes them.
// plan returns { due: [row indexes], counts: {...}, ...anything else }; the
// rest is passed back to the caller with the rows that were read.
async function pruneTab({ token, spreadsheetId, tab, plan, dryRun }) {
  if (!spreadsheetId) throw new RetentionError('not_configured');
  const accessToken = await token();
  const tabInfo = await getTab(accessToken, spreadsheetId, tab);
  const rows = await getRows(accessToken, spreadsheetId, tab);
  const { due, counts, ...extra } = await plan(rows, accessToken);
  if (!dryRun && due.length) {
    // Rows are deleted by position. If someone sorted, inserted or deleted
    // rows since the first read, those positions now hold other rows: read
    // again and delete nothing unless the tab is unchanged.
    const again = await getRows(accessToken, spreadsheetId, tab);
    if (JSON.stringify(again) !== JSON.stringify(rows)) throw new RetentionError('rows_changed');
    await deleteRows(accessToken, spreadsheetId, tabInfo, due);
  }
  return { summary: { due: due.length, deleted: dryRun ? 0 : due.length, ...counts }, ...extra };
}

// The Munich calendar day of a wall-clock time, as days since 1970-01-01.
// Periods count whole days, so a daily run at any hour deletes on the day the
// period ends, never a day later.
const dayOf = wallClockMs => Math.floor(wallClockMs / DAY_MS);

export async function pruneEvents(env, { now, dryRun, token }) {
  const days = retentionDays(env, 'EVENT_RETENTION_DAYS');
  const today = dayOf(munichWallClock(now));
  const { summary } = await pruneTab({
    token, dryRun, spreadsheetId: env.EVENTS_SPREADSHEET_ID, tab: 'Events',
    plan: rows => dueRows(rows, headerColumn(rows[0] || [], 'Event-Datum'), when => today - dayOf(when) >= days)
  });
  return summary;
}

export async function pruneContact(env, { now, dryRun, token }) {
  const days = retentionDays(env, 'CONTACT_RETENTION_DAYS');
  const today = dayOf(munichWallClock(now));
  const { summary } = await pruneTab({
    token, dryRun, spreadsheetId: env.SPREADSHEET_ID, tab: 'Contact',
    plan: rows => dueRows(rows, 0, when => today - dayOf(when) >= days)
  });
  return summary;
}

// The index of the one column whose header is exactly `name` (spaces around
// it ignored). No such column, or two of them: this part deletes nothing.
function headerColumn(header, name) {
  const found = [];
  header.forEach((cell, i) => { if (String(cell ?? '').trim() === name) found.push(i); });
  if (found.length === 0) throw new RetentionError('header_missing');
  if (found.length > 1) throw new RetentionError('header_ambiguous');
  return found[0];
}

// ---- Membership applications (Join tab and R2 files) ------------------------

export const JOIN_STATUS_HEADER = 'Status';
export const JOIN_DECIDED_HEADER = 'Entschieden am';
const ACCEPTED = 'aufgenommen';
const REJECTED = 'abgelehnt';

// Every file of one application sits in join/<submission id>/ (lib/files.js),
// and the Join row links to it as /files/join%2F<id>%2F<file>?exp=..&sig=..
// A row refers to an application if any of its cells holds that id after
// join/, encoded or not. Matching by the id rather than by the exact link
// means a cleared or edited link cell can't make a member's other file look
// like a leftover.
const SUBMISSION_RE = /join\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\//gi;

export function submissionsIn(row) {
  const ids = new Set();
  for (const cell of row) {
    if (typeof cell !== 'string' || !/join/i.test(cell)) continue;
    const text = cell.replace(/%2f/gi, '/');
    for (const m of text.matchAll(SUBMISSION_RE)) ids.add(m[1].toLowerCase());
  }
  return ids;
}

// The submission id of an R2 key under join/, or null if it has none.
function submissionOf(key) {
  const m = /^join\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\//i.exec(key);
  return m ? m[1].toLowerCase() : null;
}

// Join rows: "abgelehnt" with a decision date at least `days` ago are due.
// Returns the counts and which applications are referred to by rows that
// stay (protected) and by rows that go (rejected).
function planJoin(rows, today, days) {
  const header = rows[0] || [];
  const statusCol = headerColumn(header, JOIN_STATUS_HEADER);
  const decidedCol = headerColumn(header, JOIN_DECIDED_HEADER);
  const due = [];
  const counts = { kept: 0, undated: 0, accepted: 0, undecided: 0 };
  const protectedIds = new Set();
  const rejectedIds = new Set();
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i] || [];
    if (isEmptyRow(row)) continue;
    const status = String(row[statusCol] ?? '').trim().toLowerCase();
    let goes = false;
    if (status === ACCEPTED) counts.accepted++;
    else if (status !== REJECTED) counts.undecided++;
    else {
      const when = cellToWallClock(row[decidedCol]);
      if (when === null) counts.undated++;
      else if (today - dayOf(when) >= days) goes = true;
      else counts.kept++;
    }
    if (goes) due.push(i);
    for (const id of submissionsIn(row)) (goes ? rejectedIds : protectedIds).add(id);
  }
  // An application that a staying row also refers to is kept.
  for (const id of protectedIds) rejectedIds.delete(id);
  return { due, counts, protectedIds, rejectedIds };
}

export async function pruneJoin(env, { now, dryRun, token }) {
  const days = retentionDays(env, 'JOIN_FILE_RETENTION_DAYS');
  const today = dayOf(munichWallClock(now));
  const { summary, protectedIds, rejectedIds } = await pruneTab({
    token, dryRun, spreadsheetId: env.SPREADSHEET_ID, tab: 'Join',
    plan: rows => planJoin(rows, today, days)
  });
  return { summary, protectedIds, rejectedIds };
}

// R2 files under join/. Called only after the Join part succeeded, with the
// applications it found. A file is deleted if its application's row was due
// (deleted above, or would have been in a dry run), or if no Join row refers
// to it and it was uploaded JOIN_FILE_RETENTION_DAYS or more days ago.
export async function pruneJoinFiles(env, { now, dryRun, protectedIds, rejectedIds }) {
  const days = retentionDays(env, 'JOIN_FILE_RETENTION_DAYS');
  if (!env.UPLOADS) throw new RetentionError('not_configured');
  const today = dayOf(munichWallClock(now));

  // List everything first, then delete, so deleting can't disturb paging.
  const due = [];
  let kept = 0;
  let undated = 0;
  let orphans = 0;
  let cursor;
  do {
    const page = await env.UPLOADS.list({ prefix: JOIN_PREFIX, cursor, limit: 1000 });
    for (const object of page.objects) {
      const id = submissionOf(object.key);
      if (id && protectedIds.has(id)) { kept++; continue; }
      if (id && rejectedIds.has(id)) { due.push(object.key); continue; }
      // No Join row refers to this file.
      const uploaded = object.uploaded instanceof Date ? object.uploaded : null;
      if (!uploaded || !Number.isFinite(uploaded.getTime())) undated++;
      else if (today - dayOf(munichWallClock(uploaded)) >= days) { due.push(object.key); orphans++; }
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
  return { due: due.length, deleted, kept, undated, orphans };
}

// ---- Newsletter block list ----------------------------------------------------

// A hash cell as text, as in ../newsletter.js.
const hashCell = value => String(value ?? '').trim().replace(/^'/, '').toLowerCase();

// Block-list rows (A date, B address hash) whose date is at least `days` old
// are due, except while the hash still has a row in the Newsletter tab: such
// a row is a leftover of a failed deletion (README "Newsletter") and the
// block-list entry is what keeps it from being sent to. Counted as `listed`.
export async function pruneBlockList(env, { now, dryRun, token }) {
  const days = retentionDays(env, 'BLOCKLIST_RETENTION_DAYS');
  const today = dayOf(munichWallClock(now));
  const { summary } = await pruneTab({
    token, dryRun, spreadsheetId: env.SPREADSHEET_ID, tab: BLOCK_TAB,
    plan: async (rows, accessToken) => {
      // Only the hash column, so no address is read.
      const listed = new Set((await getRows(accessToken, env.SPREADSHEET_ID, NEWSLETTER_TAB, 'F:F'))
        .slice(1).map(row => hashCell(row && row[0])).filter(Boolean));
      const due = [];
      const counts = { kept: 0, undated: 0, listed: 0 };
      for (let i = 1; i < rows.length; i++) {
        const row = rows[i] || [];
        if (isEmptyRow(row)) continue;
        const serial = blockListSerial(row[0]);
        if (serial === null) counts.undated++;
        else if (today - Math.floor(serial - SERIAL_EPOCH) < days) counts.kept++;
        else if (listed.has(hashCell(row[1]))) counts.listed++;
        else due.push(i);
      }
      return { due, counts };
    }
  });
  return summary;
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

  // One Google token for all Sheets parts, fetched only when first needed.
  let tokenPromise;
  const token = () => {
    tokenPromise ||= sheetsToken(env).catch(() => { throw new RetentionError('google_token_failed'); });
    return tokenPromise;
  };

  const summary = { mode: dryRun ? 'dry-run' : 'delete' };
  // Each part on its own: an error stops that part only. The file part needs
  // the Join part: without a complete, successful read of the Join tab it
  // can't tell members' files from others, so it deletes nothing.
  const run = async (name, fn) => {
    try {
      summary[name] = await fn();
    } catch (e) {
      summary[name] = errorInfo(e);
    }
  };
  await run('events', () => pruneEvents(env, { now, dryRun, token }));
  await run('contact', () => pruneContact(env, { now, dryRun, token }));
  let join = null;
  await run('join', async () => {
    join = await pruneJoin(env, { now, dryRun, token });
    return join.summary;
  });
  await run('joinFiles', () => {
    if (!join) throw new RetentionError('skipped_join_failed');
    return pruneJoinFiles(env, { now, dryRun, protectedIds: join.protectedIds, rejectedIds: join.rejectedIds });
  });
  await run('blockList', () => pruneBlockList(env, { now, dryRun, token }));
  const failed = Object.values(summary).some(v => v && v.error);
  logEvent(failed ? LOG_EVENTS.RETENTION_FAILED : LOG_EVENTS.RETENTION_RUN, summary);
  return summary;
}

export function handleScheduled(controller, env, ctx) {
  const now = controller && controller.scheduledTime ? new Date(controller.scheduledTime) : new Date();
  ctx.waitUntil(runRetention(env, { now }).catch(e => logEvent(LOG_EVENTS.RETENTION_FAILED, { code: errorInfo(e).error })));
  // Independent of the retention switch: clears the email counter's earlier days.
  ctx.waitUntil(pruneEmailBudget(env));
}
