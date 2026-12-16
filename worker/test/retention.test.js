// Checklist B7: the retention job. Fake Sheets, fake R2, fake people.
// Join, its files and the block list follow the board decisions of 16 Dec 2026.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import worker from '../src/index.js';
import { runRetention, cellToWallClock, retentionDays, DEFAULT_DAYS, submissionsIn } from '../src/retention.js';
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
  ['Paul', 'Platzhalter', 'paul@example.org'],
  ['Hanna', 'Hypothetisch', 'hanna@example.org'],
  ['Tom', 'Trockenlauf', 'tom@example.net']
];

// Join tab: buildSheetRow() in src/index.js writes A to L; the board adds
// "Status" and "Entschieden am" after them.
const JOIN_HEADER = ['Zeitstempel', 'Vorname', 'Nachname', 'E-Mail', 'Hochschule', 'Niveau', 'Studiengang',
  'Sprache', 'Motivation', 'Interessen', 'Lebenslauf', 'Immatrikulationsbescheinigung', 'Status', 'Entschieden am'];
// A fake submission id, shaped like crypto.randomUUID().
const sid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const cvKey = n => `join/${sid(n)}/cv-0000000${n % 10}-Lebenslauf_${(PEOPLE[n - 1] || ['X'])[0]}.pdf`;
const enrollmentKey = n => `join/${sid(n)}/enrollment-1111111${n % 10}-Bescheinigung.pdf`;
// The signed link lib/files.js writes into the Sheet.
const link = key => `https://forms.example.workers.dev/files/${encodeURIComponent(key)}?exp=1900000000&sig=${'A'.repeat(43)}`;

function joinRow(n, status, decided) {
  const p = PEOPLE[n - 1];
  return [serial('2026-01-05 10:00:00'), p[0], p[1], p[2], 'TUM', 'Bachelor', 'Informatik', 'Deutsch',
    'Ich möchte mitmachen', 'Consulting', link(cvKey(n)), link(enrollmentKey(n)), status, decided];
}

function joinTab() {
  const hanna = joinRow(7, 'AUFGENOMMEN ', serial('2026-02-01'));
  hanna[11] = ''; // the certificate link cell was cleared by hand
  return {
    sheetId: 333, rowCount: 1000, frozenRowCount: 1,
    rows: [
      [...JOIN_HEADER],
      joinRow(1, 'abgelehnt', serial('2026-03-01')), // rejected long ago: due
      joinRow(2, 'aufgenommen', serial('2025-01-20')), // member: kept
      joinRow(3, '', serial('2025-01-01')), // no status: kept, whatever the date
      joinRow(4, ' Abgelehnt ', daysAgo(181)), // exactly 181 days, typed as text: due
      joinRow(5, 'abgelehnt', serial(daysAgo(180))), // 180 days: kept
      joinRow(6, 'abgelehnt', ''), // no decision date: kept, undated
      hanna, // member, one link cell empty: both files kept
      joinRow(8, 'in Prüfung', serial('2025-01-01')) // unknown status: kept, undecided
    ]
  };
}
const joinNames = rows => rows.slice(1).map(r => r[1]);

// Newsletter block list: A date, B address hash.
const hash = n => n.toString(16).padStart(64, '0');
const LISTED = 'ab'.repeat(32); // still on the Newsletter tab
function blockTab() {
  return {
    sheetId: 555, rowCount: 1000, frozenRowCount: 1,
    rows: [
      ['Abgemeldet', 'Hash'],
      [serial('2025-06-01 10:00:00'), hash(1)], // due
      ['15.12.2025', hash(2)], // typed date, exactly 365 days: due
      ['16.12.2025', hash(3)], // 364 days: kept
      ['2025-01-02 09:00', `'${hash(4)}`], // typed date and time: due
      ['unbekannt', hash(5)], // no readable date: kept, undated
      [serial('2025-02-01 08:00:00'), `'${LISTED.toUpperCase()}`], // old, but still listed: kept
      [serial('2026-11-30 12:00:00'), hash(7)] // recent: kept
    ]
  };
}
function newsletterTab() {
  return {
    sheetId: 444, rowCount: 1000, frozenRowCount: 1,
    rows: [
      ['E-Mail', 'Angemeldet', 'Bestätigt', 'Sprache', 'Einwilligungstext', 'Hash'],
      ['nina@example.org', serial('2024-12-01 10:00:00'), serial('2024-12-01 10:05:00'), 'de', '2026-12-15', LISTED]
    ]
  };
}

const SECRET_STRINGS = PEOPLE.flat().concat(['+49 151 0000000', 'Hello, this is my message', 'Ich möchte mitmachen',
  sid(1), sid(4), sid(90), hash(1), hash(2), LISTED]);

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

const colIndex = letters => [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

// A small in-memory Google Sheets. fail: { 'Events:values.get': 500,
// 'Contact:batchUpdate': 503, 'sheet-main:spreadsheets.get': 500, token: true }
function fakeSheets(fail = {}) {
  const books = {
    'sheet-events': { Events: eventTab() },
    'sheet-main': { Contact: contactTab(), Join: joinTab(), Newsletter: newsletterTab(), 'Newsletter-Abmeldungen': blockTab() }
  };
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
    const bookId = decodeURIComponent(m[1]);
    const book = books[bookId];
    const rest = m[2];
    const call = rest.startsWith('/values/') ? 'values.get' : rest === ':batchUpdate' ? 'batchUpdate' : 'spreadsheets.get';
    let where = bookId;
    if (call === 'values.get') where = decodeURIComponent(rest.slice('/values/'.length)).split('!')[0];
    if (call === 'batchUpdate') {
      const ids = JSON.stringify(JSON.parse(init.body).requests);
      where = Object.keys(book).find(t => ids.includes(`"sheetId":${book[t].sheetId}`)) || bookId;
    }
    const status = fail[`${where}:${call}`];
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
      const [tab, cols] = decodeURIComponent(rest.slice('/values/'.length)).split('!');
      if (!book[tab]) return new Response('Unable to parse range', { status: 400 });
      const [from, to] = cols.split(':').map(colIndex);
      // Like Google: only the asked columns, trailing empty cells left out.
      const values = book[tab].rows.map(r => {
        const part = r.slice(from, to + 1);
        while (part.length && (part[part.length - 1] === '' || part[part.length - 1] == null)) part.pop();
        return part;
      });
      return Response.json({ values });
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
  calls.ranges = () => calls.filter(c => c.path.includes('/values/')).map(c => decodeURIComponent(c.path.split('/values/')[1]));
  return { books, calls };
}

const OLD_ORPHAN = `join/${sid(90)}/cv-90909090-Lebenslauf_Unbekannt.pdf`; // 200 days, no row: due
const EDGE_ORPHAN = `join/${sid(91)}/cv-91919191-cv.pdf`; // exactly 181 days, no row: due
const NEW_ORPHAN = `join/${sid(92)}/cv-92929292-cv.pdf`; // 10 days, no row: kept

// Fake R2: both files of every Join row above (all 300 days old), three files
// no row refers to, and one file outside join/.
async function filledBucket(opts) {
  const bucket = memoryBucket(opts);
  const put = (key, age) => bucket.put(key, new Uint8Array([1]), { uploaded: new Date(NOW.getTime() - age * DAY) });
  for (let n = 1; n <= PEOPLE.length; n++) {
    await put(cvKey(n), 300);
    await put(enrollmentKey(n), 300);
  }
  await put(OLD_ORPHAN, 200);
  await put(EDGE_ORPHAN, 181);
  await put(NEW_ORPHAN, 10);
  await put('other/keep-me.pdf', 900); // outside join/: never touched
  return bucket;
}
const ALL_FILES = 2 * PEOPLE.length + 4;
const filesOf = (...ns) => ns.flatMap(n => [cvKey(n), enrollmentKey(n)]);
// What R2 holds after a delete run on the fixtures above.
const FILES_AFTER = [...filesOf(2, 3, 5, 6, 7, 8), NEW_ORPHAN, 'other/keep-me.pdf'].sort();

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
  assert.ok(!/Lebenslauf|Bescheinigung|join\/|files\/|sig=/.test(text), 'log contains a file key or link');
}

async function retentionEnv(overrides = {}) {
  return makeEnv({ RETENTION_ENABLED: 'true', RETENTION_DRY_RUN: 'false', UPLOADS: await filledBucket(), ...overrides });
}

const bucketKeys = env => [...env.UPLOADS.objects.keys()].sort();

const names = rows => rows.slice(1).map(r => r[6]);

// Counts on the fixtures above.
const JOIN_COUNTS = { kept: 1, undated: 1, accepted: 2, undecided: 2 };
const BLOCK_COUNTS = { kept: 2, undated: 1, listed: 1 };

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
});

test('Join: deletes rejected rows 181 days after the decision with their files; keeps members, undecided and recent ones', async () => {
  const { books, calls } = fakeSheets();
  captureConsole();
  const env = await retentionEnv();
  const summary = await runRetention(env, { now: NOW });

  assert.deepEqual(summary.join, { due: 2, deleted: 2, ...JOIN_COUNTS });
  const rows = books['sheet-main'].Join.rows;
  assert.deepEqual(rows[0], JOIN_HEADER, 'header kept');
  assert.deepEqual(joinNames(rows), ['Max', 'Lena', 'Mia', 'Paul', 'Hanna', 'Tom']);
  const joinRequests = calls.batchUpdates().find(r => r[0].deleteDimension?.range.sheetId === 333);
  assert.deepEqual(joinRequests.map(r => [r.deleteDimension.range.startIndex, r.deleteDimension.range.endIndex]), [[4, 5], [1, 2]], 'bottom-up');

  for (const key of filesOf(1, 4)) assert.ok(!env.UPLOADS.objects.has(key), `rejected file deleted: ${key}`);
  assert.deepEqual(summary.joinFiles, { due: 6, deleted: 6, kept: 13, undated: 0, orphans: 2 });
  assert.deepEqual(bucketKeys(env), FILES_AFTER);
});

test('Join: files of accepted and undecided rows stay however old, even if a link cell was cleared', async () => {
  fakeSheets();
  captureConsole();
  const env = await retentionEnv();
  await runRetention(env, { now: NOW });
  // Max and Hanna are members, Lena and Tom undecided; all files 300 days old.
  for (const key of filesOf(2, 3, 7, 8)) assert.ok(env.UPLOADS.objects.has(key), `kept: ${key}`);
  // Rejected, but not yet due or without a date: files kept too.
  for (const key of filesOf(5, 6)) assert.ok(env.UPLOADS.objects.has(key), `kept: ${key}`);
});

test('Join: undecided means anything but "aufgenommen" or "abgelehnt", in any case, trimmed', async () => {
  for (const status of ['', 'offen', 'abgelehnt?', 'nicht abgelehnt', 'Ablehnung', 0, null]) {
    const { books } = fakeSheets();
    books['sheet-main'].Join.rows = [JOIN_HEADER, joinRow(1, status, serial('2025-01-01'))];
    captureConsole();
    const env = await retentionEnv();
    const summary = await runRetention(env, { now: NOW });
    assert.deepEqual(summary.join, { due: 0, deleted: 0, kept: 0, undated: 0, accepted: 0, undecided: 1 }, String(status));
    assert.equal(books['sheet-main'].Join.rows.length, 2);
    for (const key of filesOf(1)) assert.ok(env.UPLOADS.objects.has(key));
  }
  for (const status of ['ABGELEHNT', '\tabgelehnt ', 'Abgelehnt']) {
    const { books } = fakeSheets();
    books['sheet-main'].Join.rows = [JOIN_HEADER, joinRow(1, status, '01.03.2026')];
    captureConsole();
    const summary = await runRetention(await retentionEnv(), { now: NOW });
    assert.equal(summary.join.deleted, 1, JSON.stringify(status));
  }
});

test('Join: files no row refers to are deleted 181 days after upload; newer ones and files outside join/ stay', async () => {
  fakeSheets();
  captureConsole();
  const env = await retentionEnv();
  const summary = await runRetention(env, { now: NOW });
  assert.ok(!env.UPLOADS.objects.has(OLD_ORPHAN));
  assert.ok(!env.UPLOADS.objects.has(EDGE_ORPHAN));
  assert.ok(env.UPLOADS.objects.has(NEW_ORPHAN));
  assert.ok(env.UPLOADS.objects.has('other/keep-me.pdf'));
  assert.equal(summary.joinFiles.orphans, 2);
});

test('Join: a rejected application that a staying row also links to keeps its files', async () => {
  const { books } = fakeSheets();
  // Someone pasted Erika's CV link into Max's row.
  books['sheet-main'].Join.rows[2][14] = link(cvKey(1));
  captureConsole();
  const env = await retentionEnv();
  const summary = await runRetention(env, { now: NOW });
  assert.equal(summary.join.deleted, 2, 'the row itself still goes');
  for (const key of filesOf(1)) assert.ok(env.UPLOADS.objects.has(key), `kept: ${key}`);
  for (const key of filesOf(4)) assert.ok(!env.UPLOADS.objects.has(key));
});

test('Join tab unreadable: no file is deleted at all, the other parts still run', async () => {
  for (const fail of [{ 'Join:values.get': 500 }, { 'Join:values.get': 403 }, { 'sheet-main:spreadsheets.get': 500 }]) {
    const { books } = fakeSheets(fail);
    const lines = captureConsole();
    const env = await retentionEnv();
    const summary = await runRetention(env, { now: NOW });
    assert.ok(summary.join.error, JSON.stringify(fail));
    assert.deepEqual(summary.joinFiles, { error: 'skipped_join_failed' });
    assert.equal(env.UPLOADS.deleteCalls.length, 0);
    assert.equal(env.UPLOADS.objects.size, ALL_FILES);
    assert.deepEqual(books['sheet-main'].Join.rows, joinTab().rows);
    assert.equal(summary.events.deleted, 3);
    assert.match(lines[0], /^\{"event":"retention_failed"/);
    assertNoPersonalData(lines);
  }
  // A Join tab that doesn't exist at all.
  const { books } = fakeSheets();
  delete books['sheet-main'].Join;
  captureConsole();
  const env = await retentionEnv();
  const summary = await runRetention(env, { now: NOW });
  assert.deepEqual(summary.join, { error: 'sheets_spreadsheets_get_failed' });
  assert.deepEqual(summary.joinFiles, { error: 'skipped_join_failed' });
  assert.equal(env.UPLOADS.objects.size, ALL_FILES);
});

test('Join: without the "Status" or "Entschieden am" header nothing is deleted, files included', async () => {
  for (const [col, name, code] of [[12, 'Statut', 'header_missing'], [13, 'Datum', 'header_missing'], [13, 'Status', 'header_ambiguous']]) {
    const { books, calls } = fakeSheets();
    books['sheet-main'].Join.rows[0][col] = name;
    captureConsole();
    const env = await retentionEnv();
    const summary = await runRetention(env, { now: NOW });
    assert.deepEqual(summary.join, { error: code }, name);
    assert.deepEqual(summary.joinFiles, { error: 'skipped_join_failed' });
    assert.equal(books['sheet-main'].Join.rows.length, 9);
    assert.equal(calls.batchUpdates().filter(r => r[0].deleteDimension?.range.sheetId === 333).length, 0);
    assert.equal(env.UPLOADS.objects.size, ALL_FILES, 'not even old leftover files are deleted');
    assert.equal(summary.contact.deleted, 3, 'the other parts still run');
  }
});

test('Join: the columns are found by their header wherever the board put them', async () => {
  const { books } = fakeSheets();
  // "Entschieden am" before "Status", two columns further right.
  for (const row of books['sheet-main'].Join.rows) {
    const [status, decided] = [row[12], row[13]];
    row[12] = ''; row[13] = ''; row[14] = decided; row[15] = status;
  }
  books['sheet-main'].Join.rows[0][12] = 'Notiz';
  captureConsole();
  const summary = await runRetention(await retentionEnv(), { now: NOW });
  assert.deepEqual(summary.join, { due: 2, deleted: 2, ...JOIN_COUNTS });
});

test('Join: rows changed between reading and deleting: no row and no file is deleted', async () => {
  const { books } = fakeSheets();
  const fakeFetch = globalThis.fetch;
  let joinReads = 0;
  globalThis.fetch = async (url, init) => {
    const res = await fakeFetch(url, init);
    if (String(url).includes('/values/Join')) {
      joinReads++;
      // The board sorts the tab right after the job's first read.
      if (joinReads === 1) books['sheet-main'].Join.rows.splice(1, 2, books['sheet-main'].Join.rows[2], books['sheet-main'].Join.rows[1]);
    }
    return res;
  };
  captureConsole();
  const env = await retentionEnv();
  const summary = await runRetention(env, { now: NOW });
  assert.deepEqual(summary.join, { error: 'rows_changed' });
  assert.deepEqual(summary.joinFiles, { error: 'skipped_join_failed' });
  assert.equal(books['sheet-main'].Join.rows.length, 9);
  assert.equal(env.UPLOADS.objects.size, ALL_FILES);
});

test('Join: a failed row deletion deletes no file', async () => {
  const { books } = fakeSheets({ 'Join:batchUpdate': 500 });
  captureConsole();
  const env = await retentionEnv();
  const summary = await runRetention(env, { now: NOW });
  assert.deepEqual(summary.join, { error: 'sheets_batchupdate_failed', status: 500 });
  assert.deepEqual(summary.joinFiles, { error: 'skipped_join_failed' });
  assert.deepEqual(books['sheet-main'].Join.rows, joinTab().rows);
  assert.equal(env.UPLOADS.objects.size, ALL_FILES);
});

test('Join: an invalid JOIN_FILE_RETENTION_DAYS deletes neither rows nor files', async () => {
  const { books } = fakeSheets();
  captureConsole();
  const env = await retentionEnv({ JOIN_FILE_RETENTION_DAYS: '6' });
  const summary = await runRetention(env, { now: NOW });
  assert.deepEqual(summary.join, { error: 'invalid_join_file_retention_days' });
  assert.deepEqual(summary.joinFiles, { error: 'skipped_join_failed' });
  assert.equal(books['sheet-main'].Join.rows.length, 9);
  assert.equal(env.UPLOADS.objects.size, ALL_FILES);
});

test('block list: rows older than 365 days are deleted; recent, undated and still-listed ones stay', async () => {
  const { books, calls } = fakeSheets();
  captureConsole();
  const summary = await runRetention(await retentionEnv(), { now: NOW });
  assert.deepEqual(summary.blockList, { due: 3, deleted: 3, ...BLOCK_COUNTS });
  const rows = books['sheet-main']['Newsletter-Abmeldungen'].rows;
  assert.deepEqual(rows[0], ['Abgemeldet', 'Hash']);
  assert.deepEqual(rows.slice(1).map(r => r[1]), [hash(3), hash(5), `'${LISTED.toUpperCase()}`, hash(7)]);
  assert.equal(books['sheet-main'].Newsletter.rows.length, 2, 'the Newsletter tab is not touched');
  // Only the hash column of the Newsletter tab is read, never the addresses.
  assert.deepEqual(calls.ranges().filter(r => r.startsWith('Newsletter!')), ['Newsletter!F:F']);
});

test('block list: a BLOCKLIST_RETENTION_DAYS of 400 keeps more', async () => {
  fakeSheets();
  captureConsole();
  const summary = await runRetention(await retentionEnv({ BLOCKLIST_RETENTION_DAYS: '400' }), { now: NOW });
  assert.deepEqual(summary.blockList, { due: 2, deleted: 2, kept: 3, undated: 1, listed: 1 });
});

test('block list: if the Newsletter tab or the block list can\'t be read, nothing is deleted there', async () => {
  for (const fail of [{ 'Newsletter:values.get': 500 }, { 'Newsletter-Abmeldungen:values.get': 500 }, { 'Newsletter-Abmeldungen:batchUpdate': 500 }]) {
    const { books } = fakeSheets(fail);
    const lines = captureConsole();
    const summary = await runRetention(await retentionEnv(), { now: NOW });
    assert.ok(summary.blockList.error, JSON.stringify(fail));
    assert.deepEqual(books['sheet-main']['Newsletter-Abmeldungen'].rows, blockTab().rows);
    assert.equal(summary.join.deleted, 2, 'the other parts still run');
    assertNoPersonalData(lines);
  }
});

test('pages through more than 1000 files and deletes in batches of at most 1000', async () => {
  fakeSheets();
  captureConsole();
  const bucket = memoryBucket();
  for (let i = 0; i < 1205; i++) {
    await bucket.put(`join/${sid(1000 + i)}/cv-x-cv.pdf`, new Uint8Array([1]), { uploaded: new Date(NOW.getTime() - (i < 1100 ? 400 : 10) * DAY) });
  }
  const summary = await runRetention(await retentionEnv({ UPLOADS: bucket }), { now: NOW });
  assert.deepEqual(summary.joinFiles, { due: 1100, deleted: 1100, kept: 105, undated: 0, orphans: 1100 });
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
  assert.deepEqual(summary.join, { due: 2, deleted: 0, ...JOIN_COUNTS });
  assert.deepEqual(summary.joinFiles, { due: 6, deleted: 0, kept: 13, undated: 0, orphans: 2 });
  assert.deepEqual(summary.blockList, { due: 3, deleted: 0, ...BLOCK_COUNTS });
  assert.equal(calls.batchUpdates().length, 0);
  assert.equal(env.UPLOADS.deleteCalls.length, 0);
  assert.equal(env.UPLOADS.objects.size, ALL_FILES);
  assert.equal(books['sheet-events'].Events.rows.length, 7);
  assert.equal(books['sheet-main'].Contact.rows.length, 6);
  assert.deepEqual(books['sheet-main'].Join.rows, joinTab().rows);
  assert.deepEqual(books['sheet-main']['Newsletter-Abmeldungen'].rows, blockTab().rows);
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

test('logs one line with counts only, no names, addresses, hashes or file names', async () => {
  fakeSheets();
  const lines = captureConsole();
  await runRetention(await retentionEnv(), { now: NOW });
  assert.equal(lines.length, 1);
  assertNoPersonalData(lines);
  assert.equal(lines[0], '{"event":"retention_run","mode":"delete",' +
    '"events":{"due":3,"deleted":3,"kept":2,"undated":1},' +
    '"contact":{"due":3,"deleted":3,"kept":2,"undated":0},' +
    '"join":{"due":2,"deleted":2,"kept":1,"undated":1,"accepted":2,"undecided":2},' +
    '"joinFiles":{"due":6,"deleted":6,"kept":13,"undated":0,"orphans":2},' +
    '"blockList":{"due":3,"deleted":3,"kept":2,"undated":1,"listed":1}}');
});

test('Sheets errors are logged without the response text', async () => {
  fakeSheets({ 'Events:values.get': 500, 'Contact:batchUpdate': 503, 'Join:values.get': 500 });
  const lines = captureConsole();
  await runRetention(await retentionEnv(), { now: NOW });
  assert.equal(lines.length, 1);
  assertNoPersonalData(lines);
  assert.match(lines[0], /^\{"event":"retention_failed".*"events":\{"error":"sheets_values_get_failed","status":500\}/);
  assert.match(lines[0], /"contact":\{"error":"sheets_batchupdate_failed","status":503\}/);
  assert.match(lines[0], /"join":\{"error":"sheets_values_get_failed","status":500\},"joinFiles":\{"error":"skipped_join_failed"\}/);
});

test('a Sheets error stops only that part; nothing else is deleted wrongly', async () => {
  const { books } = fakeSheets({ 'Events:values.get': 500 });
  captureConsole();
  const env = await retentionEnv();
  const summary = await runRetention(env, { now: NOW });
  assert.deepEqual(summary.events, { error: 'sheets_values_get_failed', status: 500 });
  assert.equal(books['sheet-events'].Events.rows.length, 7, 'event rows untouched');
  assert.equal(summary.contact.deleted, 3);
  assert.deepEqual(books['sheet-main'].Contact.rows.slice(1).map(r => r[1]), ['Lena', 'Mia']);
  assert.equal(summary.join.deleted, 2);
  assert.equal(summary.joinFiles.deleted, 6);
  assert.equal(summary.blockList.deleted, 3);
});

test('a failed batchUpdate leaves every row of that tab in place', async () => {
  const { books } = fakeSheets({ 'Events:batchUpdate': 500 });
  captureConsole();
  const summary = await runRetention(await retentionEnv(), { now: NOW });
  assert.deepEqual(summary.events, { error: 'sheets_batchupdate_failed', status: 500 });
  assert.deepEqual(books['sheet-events'].Events.rows, eventTab().rows);
  assert.equal(summary.contact.deleted, 3);
});

test('a failed Google login stops every Sheets part, and no file is deleted', async () => {
  const { books } = fakeSheets({ token: true });
  const lines = captureConsole();
  const env = await retentionEnv();
  const summary = await runRetention(env, { now: NOW });
  assert.deepEqual(summary.events, { error: 'google_token_failed' });
  assert.deepEqual(summary.contact, { error: 'google_token_failed' });
  assert.deepEqual(summary.join, { error: 'google_token_failed' });
  assert.deepEqual(summary.joinFiles, { error: 'skipped_join_failed' });
  assert.deepEqual(summary.blockList, { error: 'google_token_failed' });
  assert.equal(env.UPLOADS.objects.size, ALL_FILES);
  assert.equal(books['sheet-events'].Events.rows.length, 7);
  assertNoPersonalData(lines);
});

test('an R2 error stops only the file part; files of deleted rows go in a later run', async () => {
  const { books } = fakeSheets();
  captureConsole();
  const summary = await runRetention(await retentionEnv({ UPLOADS: memoryBucket({ failList: true }) }), { now: NOW });
  assert.deepEqual(summary.joinFiles, { error: 'error' });
  assert.equal(summary.events.deleted, 3);
  assert.equal(summary.join.deleted, 2);
  assert.equal(books['sheet-main'].Contact.rows.length, 3);

  // A later run, with R2 working again. Erika's and Jonas's rows are gone, so
  // their files (300 days old) are now leftovers and are deleted as such.
  const env = await retentionEnv();
  const next = await runRetention(env, { now: NOW });
  assert.deepEqual(next.join, { due: 0, deleted: 0, ...JOIN_COUNTS });
  assert.deepEqual(next.joinFiles, { due: 6, deleted: 6, kept: 13, undated: 0, orphans: 6 });
  assert.deepEqual(bucketKeys(env), FILES_AFTER);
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
  const { books } = fakeSheets();
  captureConsole();
  const summary = await runRetention(await retentionEnv({ BLOCKLIST_RETENTION_DAYS: '1' }), { now: NOW });
  assert.deepEqual(summary.blockList, { error: 'invalid_blocklist_retention_days' });
  assert.equal(books['sheet-main']['Newsletter-Abmeldungen'].rows.length, 8);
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
  assert.match(lines[0], /"join":\{"due":2,"deleted":0,"kept":1,"undated":1,"accepted":2,"undecided":2\}/);
  assert.match(lines[0], /"joinFiles":\{"due":6,"deleted":0,"kept":13,"undated":0,"orphans":2\}/);
  assert.match(lines[0], /"blockList":\{"due":3,"deleted":0,"kept":2,"undated":1,"listed":1\}/);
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
  assert.match(toml, /^BLOCKLIST_RETENTION_DAYS = "365"$/m);
});

test('periods: defaults, limits', () => {
  assert.equal(retentionDays({}, 'EVENT_RETENTION_DAYS'), 181);
  assert.equal(retentionDays({}, 'CONTACT_RETENTION_DAYS'), 365);
  assert.equal(retentionDays({}, 'JOIN_FILE_RETENTION_DAYS'), 181);
  assert.equal(retentionDays({}, 'BLOCKLIST_RETENTION_DAYS'), 365);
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

test('finds the application in a signed link, an old token link or a bare key; nothing else', () => {
  const id = sid(42);
  const found = cells => [...submissionsIn(cells)];
  assert.deepEqual(found([link(`join/${id}/cv-12345678-cv.pdf`)]), [id]);
  assert.deepEqual(found([`https://x.workers.dev/files/join%2f${id.toUpperCase()}%2Fcv-1-cv.pdf?token=abc`]), [id]);
  assert.deepEqual(found([`siehe join/${id}/enrollment-1-x.pdf`]), [id]);
  assert.deepEqual(found(['join/aaaa/cv.pdf', `join/${id}`, 'I want to join/help', 12345, null, '']), []);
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
    join: { due: 1, deleted: 1, accepted: 3, undecided: 2 },
    joinFiles: { error: 'Sheets said: lena@example.com' },
    blockList: { due: 1, hash: hash(1) }
  }));
  assert.deepEqual(line, {
    event: 'retention_run', mode: 'delete',
    events: { due: 1, deleted: 1, kept: 0, undated: 0 },
    join: { due: 1, deleted: 1, accepted: 3, undecided: 2 }
  });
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
  assert.equal(calls.batchUpdates().filter(r => JSON.stringify(r).includes(`"sheetId":${books['sheet-main'].Contact.sheetId}`)).length, 0);
  assert.equal(summary.events.deleted, 3, 'the other parts still run');
});
