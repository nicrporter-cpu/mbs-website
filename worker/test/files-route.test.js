// GET /files/:key. Checklist E6 (access) and B12 (clean failures, headers).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker, { contentDisposition } from '../src/index.js';
import { makeEnv, stubFetch, FILE_TOKEN, bytes } from './helpers.js';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const KEY = 'join/123e4567-e89b-42d3-a456-426614174000/cv-0a1b2c3d-cv.pdf';
const OTHER = 'join/223e4567-e89b-42d3-a456-426614174000/cv-1a1b2c3d-other.pdf';
let env;

beforeEach(async () => {
  stubFetch();
  env = await makeEnv();
  await env.UPLOADS.put(KEY, bytes.pdf(), { httpMetadata: { contentType: 'application/pdf' }, customMetadata: { originalName: 'cv.pdf' } });
});

const get = (path, token = FILE_TOKEN) => worker.fetch(
  new Request(`https://worker.example/files/${path}${token === null ? '' : `?token=${encodeURIComponent(token)}`}`), env);

test('the right token returns the file as a download', async () => {
  const res = await get(encodeURIComponent(KEY));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Content-Type'), 'application/pdf');
  assert.match(res.headers.get('Content-Disposition'), /^attachment; filename="cv\.pdf"; filename\*=UTF-8''cv\.pdf$/);
  assert.equal(res.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(res.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), null);
  assert.deepEqual(new Uint8Array(await res.arrayBuffer()), bytes.pdf());
});

test('no token, an empty token and a wrong token get 403 and no content', async () => {
  for (const token of [null, '', 'wrong', FILE_TOKEN + 'x', FILE_TOKEN.slice(0, -1)]) {
    const res = await get(encodeURIComponent(KEY), token);
    assert.equal(res.status, 403, String(token));
    assert.equal(await res.text(), 'Forbidden');
  }
});

test('an unset ADMIN_FILE_TOKEN keeps every file closed', async () => {
  env.ADMIN_FILE_TOKEN = '';
  assert.equal((await get(encodeURIComponent(KEY), '')).status, 403);
});

test('a changed file id, another person\'s missing file and odd keys get 404', async () => {
  for (const key of [KEY.replace('cv.pdf', 'cv2.pdf'), OTHER, '../secret', 'join/../../x', 'events/x', KEY + '/']) {
    const res = await get(encodeURIComponent(key));
    assert.equal(res.status, 404, key);
    assert.equal(await res.text(), 'Not found');
  }
});

test('a wrong token on another key reveals nothing about whether it exists', async () => {
  const a = await get(encodeURIComponent(KEY), 'wrong');
  const b = await get(encodeURIComponent(OTHER), 'wrong');
  assert.equal(a.status, b.status);
  assert.equal(await a.text(), await b.text());
});

test('a broken path returns 400 instead of crashing', async () => {
  const res = await get('join%2F%E0%A4%A');
  assert.equal(res.status, 400);
});

test('an old file with a Mac-style umlaut in its name downloads', async () => {
  const key = 'join/123e4567-e89b-42d3-a456-426614174000/cv-0a1b2c3d-Lebenslauf_Mu_ller.pdf';
  await env.UPLOADS.put(key, bytes.pdf(), {
    httpMetadata: { contentType: 'application/pdf' },
    customMetadata: { originalName: 'Lebenslauf_Müller.pdf' }
  });
  const res = await get(encodeURIComponent(key));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Content-Disposition'),
    `attachment; filename="Lebenslauf_Muller.pdf"; filename*=UTF-8''Lebenslauf_M%C3%BCller.pdf`);
});

test('a stored type outside the allowed list is served as a plain download', async () => {
  const key = 'join/123e4567-e89b-42d3-a456-426614174000/cv-0a1b2c3d-old.html';
  await env.UPLOADS.put(key, bytes.html(), { httpMetadata: { contentType: 'text/html' }, customMetadata: { originalName: 'old.html' } });
  const res = await get(encodeURIComponent(key));
  assert.equal(res.headers.get('Content-Type'), 'application/octet-stream');
  assert.match(res.headers.get('Content-Security-Policy'), /sandbox/);
});

test('contentDisposition never produces quotes, line breaks or non-ASCII', () => {
  const value = contentDisposition('a"b\r\ncé\u{1F600}.pdf');
  assert.match(value, /^[\x20-\x7e]+$/);
  assert.equal((value.match(/"/g) || []).length, 2);
});
