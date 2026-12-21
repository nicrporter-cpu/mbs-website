// scripts/sign-file-link.mjs: re-issues a link for a stored file. Checklist B4.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import worker from '../src/index.js';
import { makeEnv, stubFetch, FILE_LINK_SECRET, configuredLinkDays, bytes } from './helpers.js';

const SCRIPT = fileURLToPath(new URL('../scripts/sign-file-link.mjs', import.meta.url));
const KEY = 'join/123e4567-e89b-42d3-a456-426614174000/cv-0a1b2c3d-cv.pdf';
const BASE = 'https://worker.example';
const realFetch = globalThis.fetch;
let env;

beforeEach(async () => {
  stubFetch();
  env = await makeEnv();
  await env.UPLOADS.put(KEY, bytes.pdf(), { httpMetadata: { contentType: 'application/pdf' }, customMetadata: { originalName: 'cv.pdf' } });
});
afterEach(() => { globalThis.fetch = realFetch; });

// Runs the script with nothing but PATH and the given variables.
function run(args, vars = { FILE_LINK_SECRET }) {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], {
    env: { PATH: process.env.PATH, ...vars },
    encoding: 'utf8'
  });
  return { code: result.status, stdout: result.stdout, stderr: result.stderr };
}

test('a link from the script opens the file through the route', async () => {
  const { code, stdout, stderr } = run([KEY, '--base', BASE]);
  assert.equal(code, 0, stderr);
  assert.equal(stderr, '');
  const lines = stdout.trimEnd().split('\n');
  assert.equal(lines.length, 1, 'prints only the link');
  const res = await worker.fetch(new Request(lines[0]), env);
  assert.equal(res.status, 200);
  assert.deepEqual(new Uint8Array(await res.arrayBuffer()), bytes.pdf());
  assert.ok(!stdout.includes(FILE_LINK_SECRET));
});

test('an old ?token= link is turned into a signed link on the same origin', async () => {
  const old = `${BASE}/files/${encodeURIComponent(KEY)}?token=${'t'.repeat(48)}`;
  const { code, stdout, stderr } = run([old]);
  assert.equal(code, 0, stderr);
  const url = new URL(stdout.trim());
  assert.equal(url.origin, BASE);
  assert.deepEqual([...url.searchParams.keys()], ['exp', 'sig']);
  assert.equal((await worker.fetch(new Request(url), env)).status, 200);
});

test('the expiry follows FILE_LINK_DAYS, and --days can only shorten it', async () => {
  const max = Number(configuredLinkDays());
  const exp = Number(new URL(run([KEY, '--base', BASE]).stdout.trim()).searchParams.get('exp'));
  assert.ok(Math.abs(exp - (Math.floor(Date.now() / 1000) + max * 86400)) <= 5);

  const short = run([KEY, '--base', BASE, '--days', '7']);
  assert.equal(short.code, 0, short.stderr);
  assert.equal((await worker.fetch(new Request(short.stdout.trim()), env)).status, 200);

  for (const days of [String(max + 1), '0', '-1', '1.5', 'x']) {
    const r = run([KEY, '--base', BASE, '--days', days]);
    assert.notEqual(r.code, 0, days);
    assert.equal(r.stdout, '', days);
  }
});

test('keys that do not match the key pattern are refused', () => {
  for (const key of ['../secret', 'join/../../x', 'events/x', `${KEY}/`, 'join%2F%E0%A4%A', `${BASE}/other/${encodeURIComponent(KEY)}`]) {
    const r = run([key, '--base', BASE]);
    assert.notEqual(r.code, 0, key);
    assert.equal(r.stdout, '', key);
  }
});

test('the secret comes only from the environment', () => {
  const missing = run([KEY, '--base', BASE], {});
  assert.notEqual(missing.code, 0);
  assert.equal(missing.stdout, '');

  const short = run([KEY, '--base', BASE], { FILE_LINK_SECRET: 'short' });
  assert.notEqual(short.code, 0);

  const viaArgs = run([KEY, '--base', BASE, '--secret', FILE_LINK_SECRET], {});
  assert.notEqual(viaArgs.code, 0);
  assert.equal(viaArgs.stdout, '');
  assert.ok(!viaArgs.stderr.includes(FILE_LINK_SECRET));
});

test('a bare key needs --base, and --base must be https', () => {
  assert.notEqual(run([KEY]).code, 0);
  assert.notEqual(run([KEY, '--base', 'http://worker.example']).code, 0);
  assert.equal(run([KEY, '--base', 'http://localhost:8787']).code, 0);
});
