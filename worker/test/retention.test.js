// Checklist B7: the retention job. Fake Sheets, fake R2, fake people.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import worker from '../src/index.js';
import { runRetention, cellToWallClock, retentionDays, DEFAULT_DAYS } from '../src/retention.js';
import { deleteRequests } from '../src/lib/sheets.js';
import { LOG_EVENTS, logLine } from '../src/lib/log.js';
import { makeEnv, memoryBucket } from './helpers.js';

const realFetch = globalThis.fetch;
const realConsole = { log: console.log, error: console.error, warn: console.warn, info: console.info };
afterEach(() => {
  globalThis.fetch = realFetch;
  Object.assign(console, realConsole);
});

const NOW = new Date('2026-12-15T12:00:00Z'); // 13:00 in Munich
const DAY = 86_400_000;

// Sheets serial number for a Munich wall-clock date/time "YYYY-MM-DD[ HH:MM:SS]".
function serial(text) {
  const [d, t = '00:00:00'] = text.split(' ');
  const [y, mo, da] = d.split('-').map(Number);
  const [h, mi, s] = t.split(':').map(Number);
  return Date.UTC(y, mo - 1, da, h, mi, s) / DAY + 25569;
}
// The Munich calendar date `n` days before NOW, as "YYYY-MM-DD".
function daysAgo(n) {
  return new Date(Date.UTC(2026, 11, 15) - n * DAY).toISOString().slice(0, 10);
}

const EVENT_HEADER = ['Eingang', 'Status', 'Event-ID', 'Event', 'Event-Datum', 'Mitglied/Gast',
  'Vorname', 'Nachname', 'E-Mail', 'Telefon', 'Hochschule', 'Niveau', 'Studiengang',
  'Fachsemester', 'Sprache', 'Anmelde-ID', 'Mail'];
const PEOPLE = [
  ['Erika', 'Mustermann', 'erika@example.org'],
  ['Max', 'Beispiel', 'max.beispiel@example.org'],
  ['Lena', 'Testerin', 'lena@example.net'],
  ['Jonas', 'Probe', 'jonas.probe@example.com'],
  ['Mia', 'Fiktiv', 'mia@example.org'],
  ['Paul', 'Platzhalter', 'paul@example.org']
];
const SECRET_STRINGS = PEOPLE.flat().concat(['+49 151 0000000', 'Hello, this is my message']);

function eventRow(eventDate, p, id) {
  return [serial('2026-01-01 10:00:00'), 'zugesagt', 'ev-' + id, 'Testevent', eventDate, 'Gast',
    p[0], p[1], p[2], '+49 151 0000000', 'TUM', 'Bachelor', 'Informatik', '3', 'de', 'id-' + id, ''];
}
function contactRow(timestamp, p) {
  return [timestamp, p[0], p[1], p[2], 'student', 'Hello, this is my message'];
}

// Event tab: due rows at 1, 2 and 4 (two blocks), kept rows in between.
function eventTab() {
  return {
    sheetId: 111, rowCount: 1000, frozenRowCount: 1,
    rows: [
      [...EVENT_HEADER],
      eventRow(serial('2026-03-10'), PEOPLE[0], 1), // long past: due
      eventRow(serial(daysAgo(181)), PEOPLE[1], 2), // exactly 181 days: due
      eventRow(serial(daysAgo(180)), PEOPLE[2], 3), // 180 days: kept
      eventRow('2026-05-01', PEOPLE[3], 4), // stored as text, past: due
      eventRow(serial('2099-01-20'), PEOPLE[4], 5), // future: kept
      eventRow('tbd', PEOPLE[5], 6) // no date: kept, counted as undated
    ]
  };
}

// Contact tab: column A is the Munich timestamp.
function contactTab() {
  return {
    sheetId: 222, rowCount: 1000, frozenRowCount: 1,
    rows: [
      ['Timestamp', 'First name', 'Last name', 'Email', 'Role', 'Message'],
      contactRow(serial('2025-11-30 09:00:00'), PEOPLE[0]), // due
      contactRow(serial('2025-12-15 23:59:00'), PEOPLE[1]), // 365 calendar days: due
      contactRow(serial('2025-12-16 00:01:00'), PEOPLE[2]), // 364 calendar days: kept
      contactRow('2025-01-02 09:00:00', PEOPLE[3]), // text timestamp: due
      contactRow(serial('2026-12-01 18:00:00'), PEOPLE[4]) // recent: kept
    ]
  };
}

// A small in-memory Google Sheets. fail: { 'events:values.get': 500, token: true, ... }
function fakeSheets(fail = {}) {
  const books = {
    'sheet-events': { Events: eventTab() },
    'sheet-main': { Contact: contactTab(), Join: { sheetId: 333, rowCount: 1000, frozenRowCount: 1, rows: [['Timestamp']] } }
  };
  const label = { 'sheet-events': 'events', 'sheet-main': 'contact' };
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    const method = init.method || 'GET';
    calls.push({ host: u.host, method, path: u.pathname, body: init.body });
    if (u.host === 'oauth2.googleapis.com') {
      return fail.token ? new Response('token error', { status: 400 }) : Response.json({ access_token: 'fake-token' });
    }
    if (u.host !== 'sheets.googleapis.com') throw new Error(`Unexpected network call in a test: ${u.host}`);

    const m = u.pathname.match(/^\/v4\/spreadsheets\/([^/:]+)(.*)$/);
    const book = books[decodeURIComponent(m[1])];
    const rest = m[2];
    const call = rest.startsWith('/values/') ? 'values.get' : rest === ':batchUpdate' ? 'batchUpdate' : 'spreadsheets.get';
    const status = fail[`${label[decodeURIComponent(m[1])]}:${call}`];
    if (status) return new Response(`error with erika@example.org ${status}`, { status });

    if (call === 'spreadsheets.get') {
      return Response.json({
        sheets: Object.entries(book).map(([title, t]) => ({
          properties: { sheetId: t.sheetId, title, gridProperties: { rowCount: t.rowCount, frozenRowCount: t.frozenRowCount } }
        }))
      });
    }
    if (call === 'values.get') {
      assert.equal(u.searchParams.get('valueRenderOption'), 'UNFORMATTED_VALUE');
      assert.equal(u.searchParams.get('dateTimeRenderOption'), 'SERIAL_NUMBER');
      const tab = decodeURIComponent(rest.slice('/values/'.length)).split('!')[0];
      return Response.json({ values: book[tab].rows.map(r => [...r]) });
    }
    // batchUpdate: all requests or none, like Google.
    const { requests } = JSON.parse(init.body);
    const copy = structuredClone(book);
    for (const r of requests) {
      if (r.appendDimension) {
        const t = Object.values(copy).find(x => x.sheetId === r.appendDimension.sheetId);
        t.rowCount += r.appendDimension.length;
      } else if (r.deleteDimension) {
        const { sheetId, dimension, startIndex, endIndex } = r.deleteDimension.range;
        const t = Object.values(copy).find(x => x.sheetId === sheetId);
        assert.equal(dimension, 'ROWS');
        if (startIndex < 0 || endIndex > t.rowCount || startIndex >= endIndex) return new Response('bad range', { status: 400 });
        if (t.rowCount - (endIndex - startIndex) - t.frozenRowCount < 1) {
          return new Response('Sorry, it is not possible to delete all non-frozen rows.', { status: 400 });
        }
        t.rows.splice(startIndex, endIndex - startIndex);
        t.rowCount -= endIndex - startIndex;
      } else {
        return new Response('unknown request', { status: 400 });
      }
    }
    Object.assign(book, copy);
    return Response.json({ replies: [] });
  };
  calls.batchUpdates = () => calls.filter(c => c.path.endsWith(':batchUpdate')).map(c => JSON.parse(c.body).requests);
  return { books, calls };
}

// Fake R2 with files of fake applicants, some old, some recent.
async function filledBucket(opts) {
  const bucket = memoryBucket(opts);
  const put = (key, age) => bucket.put(key, new Uint8Array([1]), { uploaded: new Date(NOW.getTime() - age * DAY) });
  await put('join/aaaa/cv-1-Lebenslauf_Erika_Mustermann.pdf', 200);
  await put('join/aaaa/enrollment-1-Bescheinigung.pdf', 200);
  await put('join/bbbb/cv-2-cv.pdf', 181); // exactly 181 days: due
  await put('join/cccc/cv-3-cv.pdf', 180); // kept
  await put('join/dddd/cv-4-cv.pdf', 3); // kept
  await put('other/keep-me.pdf', 900); // outside join/: never touched
  return bucket;
}

function captureConsole() {
  const lines = [];
  for (const level of ['log', 'error', 'warn', 'info']) {
    console[level] = (...args) => lines.push(args.map(a => (typeof a === 'string' ? a : JSON.stringify(a) ?? String(a))).join(' '));
  }
  return lines;
}

function assertNoPersonalData(lines) {
  const text = lines.join('\n');
  assert.ok(!text.includes('@'), `log contains an "@": ${text}`);
  for (const s of SECRET_STRINGS) assert.ok(!text.includes(s), `log contains "${s}"`);
  assert.ok(!/Lebenslauf|Bescheinigung|join\//.test(text), 'log contains a file key');
}

async function retentionEnv(overrides = {}) {
  return makeEnv({ RETENTION_ENABLED: 'true', RETENTION_DRY_RUN: 'false', UPLOADS: await filledBucket(), ...overrides });
}

const names = rows => rows.slice(1).map(r => r[6]);

test('deletes old event rows by event date, bottom-up, and keeps the header and recent rows', async () => {
  const { books, calls } = fakeSheets();
  captureConsole();
  const summary = await runRetention(await retentionEnv(), { now: NOW });

  assert.deepEqual(summary.events, { due: 3, deleted: 3, kept: 2, undated: 1 });
  const rows = books['sheet-events'].Events.rows;
  assert.deepEqual(rows[0], EVENT_HEADER);
  assert.deepEqual(names(rows), ['Lena', 'Mia', 'Paul']);

  const eventRequests = calls.batchUpdates().find(r => r[0].deleteDimension?.range.sheetId === 111);
  assert.deepEqual(eventRequests.map(r => [r.deleteDimension.range.startIndex, r.deleteDimension.range.endIndex]), [[4, 5], [1, 3]]);
});

test('deletes contact rows older than 365 days by timestamp, keeps the header and the rest', async () => {
  const { books } = fakeSheets();
  captureConsole();
  const summary = await runRetention(await retentionEnv(), { now: NOW });
  assert.deepEqual(summary.contact, { due: 3, deleted: 3, kept: 2, undated: 0 });
  const rows = books['sheet-main'].Contact.rows;
  assert.equal(rows[0][0], 'Timestamp');
  assert.deepEqual(rows.slice(1).map(r => r[1]), ['Lena', 'Mia']);
  assert.deepEqual(books['sheet-main'].Join.rows, [['Timestamp']], 'Join tab is never touched');
});

test('deletes old application files from R2, keeps recent ones and anything outside join/', async () => {
  fakeSheets();
  captureConsole();
  const env = await retentionEnv();
  const summary = await runRetention(env, { now: NOW });
  assert.deepEqual(summary.joinFiles, { due: 3, deleted: 3, kept: 2, undated: 0 });
  assert.deepEqual([...env.UPLOADS.objects.keys()].sort(), ['join/cccc/cv-3-cv.pdf', 'join/dddd/cv-4-cv.pdf', 'other/keep-me.pdf']);
});

test('pages through more than 1000 files and deletes in batches of at most 1000', async () => {
  fakeSheets();
  captureConsole();
  const bucket = memoryBucket();
  for (let i = 0; i < 1205; i++) {
    await bucket.put(`join/${String(i).padStart(5, '0')}/cv-x-cv.pdf`, new Uint8Array([1]), { uploaded: new Date(NOW.getTime() - (i < 1100 ? 400 : 10) * DAY) });
  }
  const summary = await runRetention(await retentionEnv({ UPLOADS: bucket }), { now: NOW });
  assert.deepEqual(summary.joinFiles, { due: 1100, deleted: 1100, kept: 105, undated: 0 });
  assert.deepEqual(bucket.deleteCalls.map(c => c.length), [1000, 100]);
  assert.equal(bucket.objects.size, 105);
});

test('dry run deletes nothing and reports the right counts', async () => {
  const { books, calls } = fakeSheets();
  const lines = captureConsole();
  const env = await retentionEnv({ RETENTION_DRY_RUN: 'true' });
  const summary = await runRetention(env, { now: NOW });

  assert.equal(summary.mode, 'dry-run');
  assert.deepEqual(summary.events, { due: 3, deleted: 0, kept: 2, undated: 1 });
  assert.deepEqual(summary.contact, { due: 3, deleted: 0, kept: 2, undated: 0 });
  assert.deepEqual(summary.joinFiles, { due: 3, deleted: 0, kept: 2, undated: 0 });
  assert.equal(calls.batchUpdates().length, 0);
  assert.equal(env.UPLOADS.deleteCalls.length, 0);
  assert.equal(env.UPLOADS.objects.size, 6);
  assert.equal(books['sheet-events'].Events.rows.length, 7);
  assert.equal(books['sheet-main'].Contact.rows.length, 6);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^\{"event":"retention_run","mode":"dry-run"/);
});

test('anything but RETENTION_DRY_RUN = "false" is a dry run', async () => {
  for (const value of [undefined, '', 'no', 'False', '0']) {
    const { calls } = fakeSheets();
    captureConsole();
    const env = await retentionEnv({ RETENTION_DRY_RUN: value });
    const summary = await runRetention(env, { now: NOW });
    assert.equal(summary.mode, 'dry-run', String(value));
    assert.equal(calls.batchUpdates().length, 0);
    assert.equal(env.UPLOADS.deleteCalls.length, 0);
  }
});

test('disabled does nothing at all: no network, no R2', async () => {
  for (const value of [undefined, '', 'false', 'TRUE', 'yes']) {
    const { calls } = fakeSheets();
    const lines = captureConsole();
    const env = await retentionEnv({ RETENTION_ENABLED: value, RETENTION_DRY_RUN: 'false', UPLOADS: memoryBucket({ failList: true }) });
    env.UPLOADS.delete = () => { throw new Error('must not delete'); };
    const summary = await runRetention(env, { now: NOW });
    assert.deepEqual(summary, { mode: 'disabled' });
    assert.equal(calls.length, 0, String(value));
    assert.deepEqual(lines, ['{"event":"retention_run","mode":"disabled"}']);
  }
});

test('logs one line with counts only, no names, addresses or file names', async () => {
  fakeSheets();
  const lines = captureConsole();
  await runRetention(await retentionEnv(), { now: NOW });
  assert.equal(lines.length, 1);
  assertNoPersonalData(lines);
  assert.match(lines[0], /^\{"event":"retention_run","mode":"delete","events":\{"due":3,"deleted":3/);
});

test('Sheets errors are logged without the response text', async () => {
  fakeSheets({ 'events:values.get': 500, 'contact:batchUpdate': 503 });
  const lines = captureConsole();
  await runRetention(await retentionEnv(), { now: NOW });
  assert.equal(lines.length, 1);
  assertNoPersonalData(lines);
  assert.match(lines[0], /^\{"event":"retention_failed".*"events":\{"error":"sheets_values_get_failed","status":500\}/);
  assert.match(lines[0], /"contact":\{"error":"sheets_batchupdate_failed","status":503\}/);
});

test('a Sheets error stops only that part; nothing else is deleted wrongly', async () => {
  const { books } = fakeSheets({ 'events:values.get': 500 });
  captureConsole();
  const env = await retentionEnv();
  const summary = await runRetention(env, { now: NOW });
  assert.deepEqual(summary.events, { error: 'sheets_values_get_failed', status: 500 });
  assert.equal(books['sheet-events'].Events.rows.length, 7, 'event rows untouched');
  assert.equal(summary.contact.deleted, 3);
  assert.deepEqual(books['sheet-main'].Contact.rows.slice(1).map(r => r[1]), ['Lena', 'Mia']);
  assert.equal(summary.joinFiles.deleted, 3);
});

test('a failed batchUpdate leaves every row of that tab in place', async () => {
  const { books } = fakeSheets({ 'events:batchUpdate': 500 });
  captureConsole();
  const summary = await runRetention(await retentionEnv(), { now: NOW });
  assert.deepEqual(summary.events, { error: 'sheets_batchupdate_failed', status: 500 });
  assert.deepEqual(books['sheet-events'].Events.rows, eventTab().rows);
  assert.equal(summary.contact.deleted, 3);
});

test('a failed Google login stops both Sheets parts, R2 still runs', async () => {
  const { books } = fakeSheets({ token: true });
  const lines = captureConsole();
  const env = await retentionEnv();
  const summary = await runRetention(env, { now: NOW });
  assert.deepEqual(summary.events, { error: 'google_token_failed' });
  assert.deepEqual(summary.contact, { error: 'google_token_failed' });
  assert.equal(summary.joinFiles.deleted, 3);
  assert.equal(books['sheet-events'].Events.rows.length, 7);
  assertNoPersonalData(lines);
});

test('an R2 error stops only the file part', async () => {
  const { books } = fakeSheets();
  captureConsole();
  const summary = await runRetention(await retentionEnv({ UPLOADS: memoryBucket({ failList: true }) }), { now: NOW });
  assert.deepEqual(summary.joinFiles, { error: 'error' });
  assert.equal(summary.events.deleted, 3);
  assert.equal(books['sheet-main'].Contact.rows.length, 3);
});

test('a missing "Event-Datum" column deletes nothing in the event tab', async () => {
  const { books } = fakeSheets();
  books['sheet-events'].Events.rows[0][4] = 'Datum';
  captureConsole();
  const summary = await runRetention(await retentionEnv(), { now: NOW });
  assert.deepEqual(summary.events, { error: 'header_missing' });
  assert.equal(books['sheet-events'].Events.rows.length, 7);
});

test('an invalid period stops that part only', async () => {
  for (const value of ['abc', '5', '-181', '181.5', '99999']) {
    const { books } = fakeSheets();
    captureConsole();
    const summary = await runRetention(await retentionEnv({ EVENT_RETENTION_DAYS: value }), { now: NOW });
    assert.deepEqual(summary.events, { error: 'invalid_event_retention_days' }, value);
    assert.equal(books['sheet-events'].Events.rows.length, 7);
    assert.equal(summary.contact.deleted, 3);
  }
});

test('when every data row is due and the header is frozen, an empty row is added first', async () => {
  const { books, calls } = fakeSheets();
  const tab = books['sheet-events'].Events;
  tab.rows = [EVENT_HEADER, eventRow(serial('2026-01-10'), PEOPLE[0], 1), eventRow(serial('2026-02-10'), PEOPLE[1], 2)];
  tab.rowCount = 3; // no empty rows below the data
  captureConsole();
  const summary = await runRetention(await retentionEnv(), { now: NOW });
  assert.deepEqual(summary.events, { due: 2, deleted: 2, kept: 0, undated: 0 });
  assert.deepEqual(books['sheet-events'].Events.rows, [EVENT_HEADER]);
  assert.ok(calls.batchUpdates().some(r => r[0].appendDimension));
});

test('the cron handler runs the job at the scheduled time; boundary days count at 03:17 UTC too', async () => {
  const { books } = fakeSheets();
  const lines = captureConsole();
  const env = await retentionEnv({ RETENTION_DRY_RUN: 'true' });
  const pending = [];
  const scheduledTime = Date.parse('2026-12-15T03:17:00Z');
  worker.scheduled({ scheduledTime, cron: '17 3 * * *' }, env, { waitUntil: p => pending.push(p) });
  await Promise.all(pending);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /"events":\{"due":3,"deleted":0,"kept":2,"undated":1\}/);
  assert.match(lines[0], /"contact":\{"due":3,"deleted":0,"kept":2,"undated":0\}/);
  assert.match(lines[0], /"joinFiles":\{"due":3,"deleted":0,"kept":2,"undated":0\}/);
  assert.equal(books['sheet-events'].Events.rows.length, 7);
});

test('wrangler.toml ships the job switched off, in dry-run mode, once a day', () => {
  const toml = fs.readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  assert.match(toml, /^RETENTION_ENABLED = "false"$/m);
  assert.match(toml, /^RETENTION_DRY_RUN = "true"$/m);
  assert.match(toml, /^crons = \["17 3 \* \* \*"\]$/m);
  for (const [name, days] of Object.entries(DEFAULT_DAYS)) {
    assert.match(toml, new RegExp(`^${name} = "${days}"$`, 'm'), name);
  }
});

test('periods: defaults, limits', () => {
  assert.equal(retentionDays({}, 'EVENT_RETENTION_DAYS'), 181);
  assert.equal(retentionDays({}, 'CONTACT_RETENTION_DAYS'), 365);
  assert.equal(retentionDays({}, 'JOIN_FILE_RETENTION_DAYS'), 181);
  assert.equal(retentionDays({ EVENT_RETENTION_DAYS: ' 200 ' }, 'EVENT_RETENTION_DAYS'), 200);
  assert.throws(() => retentionDays({ EVENT_RETENTION_DAYS: '29' }, 'EVENT_RETENTION_DAYS'));
});

test('reads serial numbers and both text date formats, refuses anything else', () => {
  assert.equal(cellToWallClock(serial('2026-05-01')), Date.UTC(2026, 4, 1));
  assert.equal(cellToWallClock('2026-05-01'), Date.UTC(2026, 4, 1));
  assert.equal(cellToWallClock('2026-05-01 10:11:12'), Date.UTC(2026, 4, 1, 10, 11, 12));
  assert.equal(cellToWallClock('01.05.2026'), Date.UTC(2026, 4, 1));
  for (const bad of ['', 'tbd', '2026-02-31', '31.02.2026', 3, null, undefined, '2026-05-01 25:00:00']) {
    assert.equal(cellToWallClock(bad), null, String(bad));
  }
});

test('deleteRequests merges neighbours, goes bottom-up and never touches the header', () => {
  const ranges = deleteRequests(7, [2, 9, 3, 8, 5, 3]).map(r => [r.deleteDimension.range.startIndex, r.deleteDimension.range.endIndex]);
  assert.deepEqual(ranges, [[8, 10], [5, 6], [2, 4]]);
  assert.throws(() => deleteRequests(7, [0, 1]));
});

test('the retention log line keeps only counts and codes; anything else drops that part', () => {
  const line = JSON.parse(logLine(LOG_EVENTS.RETENTION_RUN, {
    mode: 'delete',
    events: { due: 1, deleted: 1, kept: 0, undated: 0 },
    contact: { due: 1, name: 'Lena' },
    joinFiles: { error: 'Sheets said: lena@example.com' }
  }));
  assert.deepEqual(line, { event: 'retention_run', mode: 'delete', events: { due: 1, deleted: 1, kept: 0, undated: 0 } });
});

test('rows changed between reading and deleting: nothing is deleted in that tab', async () => {
  const { books, calls } = fakeSheets();
  const fakeFetch = globalThis.fetch;
  let contactReads = 0;
  // Someone inserts a row at the top of Contact right after the job's first read.
  globalThis.fetch = async (url, init) => {
    const res = await fakeFetch(url, init);
    if (String(url).includes('/values/Contact')) {
      contactReads++;
      if (contactReads === 1) books['sheet-main'].Contact.rows.splice(1, 0, ['2026-12-15 09:00:00', 'Neu']);
    }
    return res;
  };
  captureConsole();
  const before = structuredClone(books['sheet-main'].Contact.rows);
  const summary = await runRetention(await retentionEnv(), { now: NOW });
  assert.deepEqual(summary.contact, { error: 'rows_changed' });
  const expected = [...before];
  expected.splice(1, 0, ['2026-12-15 09:00:00', 'Neu']);
  assert.deepEqual(books['sheet-main'].Contact.rows, expected, 'only the inserted row changed Contact');
  assert.equal(calls.batchUpdates().filter(r => JSON.stringify(r).includes(String(books['sheet-main'].Contact.sheetId))).length, 0);
  assert.equal(summary.events.deleted, 3, 'the other parts still run');
});
