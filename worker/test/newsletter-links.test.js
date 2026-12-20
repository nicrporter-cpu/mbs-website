// scripts/newsletter-links.mjs: unsubscribe links for a newsletter send.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import worker from '../src/index.js';
import { makeEnv, stubFetch, tokenRequest, NEWSLETTER_SECRET } from './helpers.js';

const SCRIPT = fileURLToPath(new URL('../scripts/newsletter-links.mjs', import.meta.url));
const realFetch = globalThis.fetch;
let calls;
beforeEach(() => { calls = stubFetch(); });
afterEach(() => { globalThis.fetch = realFetch; });

function run(args, input = '', vars = { NEWSLETTER_SECRET }) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { env: { PATH: process.env.PATH, ...vars }, input, encoding: 'utf8' });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

const csvRows = text => text.trimEnd().split('\n').map(l => l.split(','));

test('one address on the command line gives a link that unsubscribes it', async () => {
  const { code, stdout, stderr } = run(['Erika@Example.org']);
  assert.equal(code, 0, stderr);
  const rows = csvRows(stdout);
  assert.deepEqual(rows[0], ['E-Mail', 'Abmeldelink']);
  assert.equal(rows.length, 2);
  assert.equal(rows[1][0], 'Erika@Example.org');
  const link = new URL(rows[1][1]);
  assert.equal(link.origin, 'https://munich-business-society.com');
  assert.equal(link.pathname, '/newsletter/unsubscribe/');
  assert.equal(link.searchParams.get('lang'), 'de');
  const token = link.hash.slice('#u='.length);
  const env = await makeEnv();
  const res = await worker.fetch(tokenRequest('unsubscribe', token), env);
  assert.equal(res.status, 200);
  assert.equal(calls.tab('sheet-main', 'Newsletter-Abmeldungen').length, 1);
  assert.ok(!stdout.includes(NEWSLETTER_SECRET));
});

test('rows pasted from the Sheet: header skipped, language taken from the row, duplicates once', () => {
  const pasted = [
    'E-Mail\tAngemeldet\tBestätigt\tSprache',
    'a@example.org\t2026-12-20 10:00:00\t2026-12-20 10:05:00\ten',
    'b@example.org\t2026-12-20 11:00:00\t2026-12-20 11:01:00\tde',
    'A@example.org\t2026-12-21 10:00:00\t2026-12-21 10:05:00\ten',
    '',
    'not an address\t\t\t'
  ].join('\n');
  const { code, stdout, stderr } = run([], pasted);
  assert.equal(code, 0, stderr);
  const rows = csvRows(stdout);
  assert.equal(rows.length, 3);
  assert.equal(rows[1][0], 'a@example.org');
  assert.equal(new URL(rows[1][1]).searchParams.get('lang'), 'en');
  assert.equal(new URL(rows[2][1]).searchParams.get('lang'), 'de');
  assert.match(stderr, /line 6/);
  assert.ok(!stderr.includes('not an address'), 'skipped lines are named by number only');
});

test('without the secret the script stops and prints no link', () => {
  const { code, stdout, stderr } = run(['erika@example.org'], '', {});
  assert.notEqual(code, 0);
  assert.equal(stdout, '');
  assert.match(stderr, /NEWSLETTER_SECRET/);
});

test('the secret is never taken from the command line', () => {
  const { code, stdout } = run(['--secret', NEWSLETTER_SECRET]);
  assert.notEqual(code, 0);
  assert.equal(stdout, '');
});
