// Regression tests for findings from the G4 review of the new features.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { createConfirmToken, createUnsubscribeToken, addressHash } from '../src/lib/newsletter.js';
import { validate } from '../src/lib/validate.js';
import { makeEnv, stubFetch, captureConsole, forms, submitRequest, tokenRequest, memoryLimiter } from './helpers.js';

const realFetch = globalThis.fetch;
const realNow = Date.now;
afterEach(() => { globalThis.fetch = realFetch; Date.now = realNow; });

async function at(iso, fn) {
  const fixed = Date.parse(iso);
  Date.now = () => fixed;
  try { return await fn(); } finally { Date.now = realNow; }
}

const EMAIL = 'erika@example.org';
const SUBSCRIBERS_HEADER = ['E-Mail', 'Angemeldet', 'Bestätigt', 'Sprache', 'Einwilligungstext', 'Hash'];

async function confirmWith({ blockRows, signedAt, clickAt, subscriberRows = [] }) {
  const env = await makeEnv();
  const calls = stubFetch();
  calls.seed('sheet-main', 'Newsletter', [SUBSCRIBERS_HEADER, ...subscriberRows]);
  calls.seed('sheet-main', 'Newsletter-Abmeldungen', [['Abgemeldet', 'Hash'], ...blockRows]);
  const token = await createConfirmToken(env, { email: EMAIL, lang: 'en', now: Date.parse(signedAt) });
  const con = captureConsole();
  try {
    const res = await at(clickAt, () => worker.fetch(tokenRequest('confirm', token), env));
    return { res, body: await res.json(), rows: calls.tab('sheet-main', 'Newsletter') };
  } finally { con.restore(); }
}

test('the October clock change cannot turn a link signed before an unsubscribe into new consent', async () => {
  const hash = await addressHash(EMAIL);
  // 00:40 UTC signup (02:40 CEST), 01:10 UTC unsubscribe (02:10 CET, the repeated hour), 01:20 UTC click.
  const { res, body, rows } = await confirmWith({
    blockRows: [['2026-10-25 02:10:00', hash]], signedAt: '2026-10-25T00:40:00Z', clickAt: '2026-10-25T01:20:00Z'
  });
  assert.equal(res.status, 409);
  assert.deepEqual(body, { ok: false, error: 'unsubscribed' });
  assert.equal(rows.length, 1, 'no consent row added');
});

test('block-list dates typed by hand in other formats still block older links', async () => {
  const hash = await addressHash(EMAIL);
  for (const cell of ['16.12.2026 10:00', '16.12.2026', '2026-12-16', '16.12.2026 10:00:30', 46372]) {
    const { res, rows } = await confirmWith({
      blockRows: [[cell, hash]], signedAt: '2026-12-15T08:00:00Z', clickAt: '2026-12-16T12:00:00Z'
    });
    assert.equal(res.status, 409, `block entry ${JSON.stringify(cell)} was not applied`);
    assert.equal(rows.length, 1);
  }
});

test('a block-list row for the address with an unreadable date blocks every confirmation', async () => {
  const hash = await addressHash(EMAIL);
  const { res, rows } = await confirmWith({
    blockRows: [['last Tuesday', hash]], signedAt: '2026-12-15T08:00:00Z', clickAt: '2026-12-15T09:00:00Z'
  });
  assert.equal(res.status, 409);
  assert.equal(rows.length, 1);
});

test('a fresh signup well after an unsubscribe is still new consent', async () => {
  const hash = await addressHash(EMAIL);
  const { res, rows } = await confirmWith({
    blockRows: [['2026-12-01 10:00:00', hash]], signedAt: '2026-12-15T08:00:00Z', clickAt: '2026-12-15T09:00:00Z'
  });
  assert.equal(res.status, 200);
  assert.equal(rows.length, 2);
});

test('clicking the same unsubscribe link again adds no second block-list row', async () => {
  const env = await makeEnv();
  const calls = stubFetch();
  calls.seed('sheet-main', 'Newsletter', [SUBSCRIBERS_HEADER]);
  calls.seed('sheet-main', 'Newsletter-Abmeldungen', [['Abgemeldet', 'Hash']]);
  const token = await createUnsubscribeToken(env, EMAIL);
  for (let i = 0; i < 3; i++) {
    const res = await worker.fetch(tokenRequest('unsubscribe', token), env);
    assert.equal(res.status, 200);
  }
  const rows = calls.tab('sheet-main', 'Newsletter-Abmeldungen');
  assert.equal(rows.length, 2, 'header plus one block row');
  assert.equal(rows[1][1], await addressHash(EMAIL));
});

test('unsubscribing again after a new confirmation adds a new block-list row', async () => {
  const env = await makeEnv();
  const calls = stubFetch();
  const hash = await addressHash(EMAIL);
  calls.seed('sheet-main', 'Newsletter', [SUBSCRIBERS_HEADER, [EMAIL, '2026-12-10 10:00:00', '2026-12-10 10:05:00', 'en', 'v', hash]]);
  calls.seed('sheet-main', 'Newsletter-Abmeldungen', [['Abgemeldet', 'Hash'], ['2026-12-01 10:00:00', hash]]);
  const token = await createUnsubscribeToken(env, EMAIL);
  const res = await worker.fetch(tokenRequest('unsubscribe', token), env);
  assert.equal(res.status, 200);
  assert.equal(calls.tab('sheet-main', 'Newsletter-Abmeldungen').length, 3);
});

test('email fields refuse brackets, quotes, commas and semicolons on every form', async () => {
  for (const email of ['<erika@example.org>', '"Erika" erika@example.org', 'erika@example.org,x@y.zz', 'erika@example.org;x@y.zz']) {
    for (const [type, field] of [['contact', 'email'], ['join', 'email'], ['event', 'email']]) {
      const form = forms[type]({ [field]: email });
      const result = await validate(type, form);
      assert.equal(result.valid, false, `${type} accepted ${email}`);
      assert.equal(result.errors[field], 'invalid_email');
    }
  }
});

test('the per-recipient limit counts plus-address variants of one mailbox together', async () => {
  const env = await makeEnv({ SUBMIT_IP_LIMITER: memoryLimiter(1000) });
  const calls = stubFetch();
  const statuses = [];
  for (const email of ['erika@example.org', 'Erika+1@example.org', 'erika+news@Example.org']) {
    statuses.push((await worker.fetch(submitRequest(forms.contact({ email })), env)).status);
  }
  assert.deepEqual(statuses, [200, 200, 429]);
  assert.equal(calls.emails().length, 4);
});
