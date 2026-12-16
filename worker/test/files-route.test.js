// GET /files/:key. Checklist E6 and B4 (signed links per file), B12 (clean
// failures, headers).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker, { contentDisposition } from '../src/index.js';
import { signFileLink, fileLinkSignature } from '../src/lib/filelink.js';
import { makeEnv, stubFetch, FILE_LINK_SECRET, configuredLinkDays, bytes } from './helpers.js';

const realFetch = globalThis.fetch;
const realWarn = console.warn;
let warnings;
afterEach(() => { globalThis.fetch = realFetch; console.warn = realWarn; });

const KEY = 'join/123e4567-e89b-42d3-a456-426614174000/cv-0a1b2c3d-cv.pdf';
const OTHER = 'join/223e4567-e89b-42d3-a456-426614174000/cv-1a1b2c3d-other.pdf';
const BASE = 'https://worker.example';
const DAY = 86400;
const nowSeconds = () => Math.floor(Date.now() / 1000);
let env;

beforeEach(async () => {
  stubFetch();
  warnings = [];
  console.warn = (...args) => warnings.push(args);
  env = await makeEnv();
  await env.UPLOADS.put(KEY, bytes.pdf(), { httpMetadata: { contentType: 'application/pdf' }, customMetadata: { originalName: 'cv.pdf' } });
});

const open = url => worker.fetch(new Request(url), env);
const link = (key = KEY, opts) => signFileLink(FILE_LINK_SECRET, BASE, key, opts);

// A link with a chosen exp, signed with the given secret.
async function linkWithExp(exp, { key = KEY, secret = FILE_LINK_SECRET } = {}) {
  const sig = await fileLinkSignature(secret, key, String(exp));
  return `${BASE}/files/${encodeURIComponent(key)}?exp=${exp}&sig=${sig}`;
}

async function assertForbidden(url, label) {
  const res = await open(url);
  assert.equal(res.status, 403, label);
  assert.equal(await res.text(), 'Forbidden', label);
  assert.equal(res.headers.get('Content-Disposition'), null, label);
  assert.equal(res.headers.get('Content-Type'), 'text/plain; charset=utf-8', label);
}

test('a freshly signed link returns the file as a download', async () => {
  const res = await open(await link());
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Content-Type'), 'application/pdf');
  assert.match(res.headers.get('Content-Disposition'), /^attachment; filename="cv\.pdf"; filename\*=UTF-8''cv\.pdf$/);
  assert.equal(res.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(res.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), null);
  assert.deepEqual(new Uint8Array(await res.arrayBuffer()), bytes.pdf());
  assert.equal(warnings.length, 0);
});

test('a link has the documented shape and its expiry follows FILE_LINK_DAYS', async () => {
  const url = new URL(await link(KEY, { days: Number(configuredLinkDays()) }));
  assert.equal(url.pathname, `/files/${encodeURIComponent(KEY)}`);
  assert.deepEqual([...url.searchParams.keys()], ['exp', 'sig']);
  assert.match(url.searchParams.get('sig'), /^[A-Za-z0-9_-]{43}$/);
  const exp = Number(url.searchParams.get('exp'));
  assert.ok(Math.abs(exp - (nowSeconds() + Number(configuredLinkDays()) * DAY)) <= 2);
});

test('a link signed for one file does not open another', async () => {
  await env.UPLOADS.put(OTHER, bytes.pdf(), { httpMetadata: { contentType: 'application/pdf' }, customMetadata: { originalName: 'other.pdf' } });
  const url = new URL(await link(KEY));
  url.pathname = `/files/${encodeURIComponent(OTHER)}`;
  await assertForbidden(url.href, 'other key');
});

test('an altered key, exp or sig gets 403 and no content', async () => {
  const good = new URL(await link());
  const exp = good.searchParams.get('exp');
  const sig = good.searchParams.get('sig');
  const flip = c => (c === 'A' ? 'B' : 'A');

  const changedKey = new URL(good);
  changedKey.pathname = `/files/${encodeURIComponent(KEY.replace('cv.pdf', 'cv2.pdf'))}`;
  await assertForbidden(changedKey.href, 'key');

  for (const newExp of [String(Number(exp) - 1), String(Number(exp) + 1), `0${exp}`, `${exp}.0`, `+${exp}`]) {
    const u = new URL(good);
    u.searchParams.set('exp', newExp);
    await assertForbidden(u.href, `exp ${newExp}`);
  }

  for (const newSig of [flip(sig[0]) + sig.slice(1), sig.slice(0, -1) + flip(sig.at(-1)), sig.slice(0, -1), sig + 'A',
    sig.toLowerCase() === sig ? sig.toUpperCase() : sig.toLowerCase(), '']) {
    const u = new URL(good);
    u.searchParams.set('sig', newSig);
    await assertForbidden(u.href, `sig ${newSig}`);
  }
});

test('a missing exp, missing sig or repeated parameter gets 403', async () => {
  const good = new URL(await link());
  for (const name of ['exp', 'sig']) {
    const u = new URL(good);
    u.searchParams.delete(name);
    await assertForbidden(u.href, `without ${name}`);
  }
  const bare = new URL(good);
  bare.search = '';
  await assertForbidden(bare.href, 'no query');

  const twice = new URL(good);
  twice.searchParams.append('sig', good.searchParams.get('sig'));
  await assertForbidden(twice.href, 'sig twice');
});

test('an expired link gets 403', async () => {
  await assertForbidden(await linkWithExp(nowSeconds() - 1), 'one second ago');
  await assertForbidden(await linkWithExp(nowSeconds()), 'now');
  await assertForbidden(await link(KEY, { now: Date.now() - 184 * DAY * 1000 }), 'issued 184 days ago');
});

test('a link signed with another secret gets 403', async () => {
  const other = 'another-file-link-secret-'.padEnd(48, 'z');
  await assertForbidden(await signFileLink(other, BASE, KEY), 'other secret');
});

test('an expiry beyond FILE_LINK_DAYS plus one day gets 403', async () => {
  const max = Number(configuredLinkDays());
  await assertForbidden(await linkWithExp(nowSeconds() + (max + 1) * DAY + 60), 'just past the limit');
  await assertForbidden(await linkWithExp(nowSeconds() + 100 * 365 * DAY), 'a hundred years');
  assert.equal((await open(await linkWithExp(nowSeconds() + (max + 1) * DAY - 60))).status, 200, 'inside the slack');

  env.FILE_LINK_DAYS = '7';
  await assertForbidden(await linkWithExp(nowSeconds() + 30 * DAY), 'lowered limit');
  assert.equal((await open(await linkWithExp(nowSeconds() + 7 * DAY))).status, 200);
});

test('old ?token= links get 403, also with the old token value', async () => {
  const oldToken = 'test-file-token-'.padEnd(48, 'x');
  env.ADMIN_FILE_TOKEN = oldToken; // left over in production until deleted
  for (const token of [oldToken, FILE_LINK_SECRET, '']) {
    await assertForbidden(`${BASE}/files/${encodeURIComponent(KEY)}?token=${encodeURIComponent(token)}`, `token ${token}`);
  }
  const good = new URL(await link());
  good.searchParams.delete('sig');
  good.searchParams.set('token', oldToken);
  await assertForbidden(good.href, 'exp with token');
});

test('without a usable FILE_LINK_SECRET every file stays closed', async () => {
  for (const secret of [undefined, '', 'short']) {
    env.FILE_LINK_SECRET = secret;
    await assertForbidden(await linkWithExp(nowSeconds() + DAY, { secret: secret || 'x' }), `secret ${secret}`);
  }
});

test('a rejected link is logged with a reason, never with the key or signature', async () => {
  const good = new URL(await link());
  const bad = new URL(good);
  bad.searchParams.set('sig', 'A'.repeat(43));
  await open(bad.href);
  await open(await linkWithExp(nowSeconds() - 1));
  assert.deepEqual(warnings.map(args => JSON.parse(args[0])), [
    { event: 'file_auth_rejected', code: 'bad_signature' },
    { event: 'file_auth_rejected', code: 'expired' },
  ]);
  const logged = JSON.stringify(warnings);
  assert.ok(!logged.includes('join/') && !logged.includes(good.searchParams.get('sig')) && !logged.includes(FILE_LINK_SECRET));
});

test('a wrong signature on another key reveals nothing about whether it exists', async () => {
  const sig = 'A'.repeat(43);
  const exp = nowSeconds() + DAY;
  const a = await open(`${BASE}/files/${encodeURIComponent(KEY)}?exp=${exp}&sig=${sig}`);
  const b = await open(`${BASE}/files/${encodeURIComponent(OTHER)}?exp=${exp}&sig=${sig}`);
  assert.equal(a.status, 403);
  assert.equal(a.status, b.status);
  assert.equal(await a.text(), await b.text());
});

test('a validly signed but missing file and odd keys get 404', async () => {
  for (const key of [KEY.replace('cv.pdf', 'cv2.pdf'), OTHER, '../secret', 'join/../../x', 'events/x', KEY + '/']) {
    const res = await open(await link(key));
    assert.equal(res.status, 404, key);
    assert.equal(await res.text(), 'Not found');
  }
});

test('a broken path returns 400 instead of crashing', async () => {
  const res = await open(`${BASE}/files/join%2F%E0%A4%A?exp=${nowSeconds() + DAY}&sig=${'A'.repeat(43)}`);
  assert.equal(res.status, 400);
});

test('an old file with a Mac-style umlaut in its name downloads', async () => {
  const key = 'join/123e4567-e89b-42d3-a456-426614174000/cv-0a1b2c3d-Lebenslauf_Mu_ller.pdf';
  await env.UPLOADS.put(key, bytes.pdf(), {
    httpMetadata: { contentType: 'application/pdf' },
    customMetadata: { originalName: 'Lebenslauf_Müller.pdf' }
  });
  const res = await open(await link(key));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Content-Disposition'),
    `attachment; filename="Lebenslauf_Muller.pdf"; filename*=UTF-8''Lebenslauf_M%C3%BCller.pdf`);
});

test('a stored type outside the allowed list is served as a plain download', async () => {
  const key = 'join/123e4567-e89b-42d3-a456-426614174000/cv-0a1b2c3d-old.html';
  await env.UPLOADS.put(key, bytes.html(), { httpMetadata: { contentType: 'text/html' }, customMetadata: { originalName: 'old.html' } });
  const res = await open(await link(key));
  assert.equal(res.headers.get('Content-Type'), 'application/octet-stream');
  assert.match(res.headers.get('Content-Security-Policy'), /sandbox/);
});

test('contentDisposition never produces quotes, line breaks or non-ASCII', () => {
  const value = contentDisposition('a"b\r\ncé\u{1F600}.pdf');
  assert.match(value, /^[\x20-\x7e]+$/);
  assert.equal((value.match(/"/g) || []).length, 2);
});

test('a correctly signed link for a key outside the upload pattern serves nothing', async () => {
  // Objects that exist in the bucket but are not Join uploads, e.g. a backup
  // or a key written by hand. Even a valid signature must not open them.
  for (const key of ['backup/export.csv', 'join/notes.txt', 'join/123e4567-e89b-42d3-a456-426614174000/other-0a1b2c3d-x.pdf']) {
    await env.UPLOADS.put(key, bytes.pdf(), { httpMetadata: { contentType: 'application/pdf' } });
    const res = await open(await link(key));
    assert.equal(res.status, 404, key);
    assert.equal(await res.text(), 'Not found', key);
    assert.equal(res.headers.get('Content-Disposition'), null, key);
  }
});
