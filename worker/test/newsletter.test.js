// Checklist B3 (double opt-in) and D14 (unsubscribe, block list).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import worker from '../src/index.js';
import {
  NEWSLETTER_CONSENT_VERSION, CONFIRM_TTL_MS, createConfirmToken, readConfirmToken,
  createUnsubscribeToken, readUnsubscribeToken, unsubscribeUrl
} from '../src/lib/newsletter.js';
import { sha256Hex } from '../src/lib/secure.js';
import { munichTime, munichSerial, cellSerial } from '../src/lib/time.js';
import * as helpers from './helpers.js';
import { makeEnv, stubFetch, tokenRequest, forms, submitRequest, NEWSLETTER_SECRET, configuredLimits } from './helpers.js';

const realFetch = globalThis.fetch;
let calls;
beforeEach(() => { calls = stubFetch(); });
afterEach(() => { globalThis.fetch = realFetch; });

const SHEET = 'sheet-main';
let ipCounter = 0;
const freshIp = () => `198.51.100.${(ipCounter++ % 250) + 1}`;

async function post(env, action, token, opts = {}) {
  const res = await worker.fetch(tokenRequest(action, token, { ip: freshIp(), ...opts }), env);
  return { status: res.status, body: await res.json(), headers: res.headers };
}

const subscribers = () => calls.tab(SHEET, 'Newsletter');
const blockList = () => calls.tab(SHEET, 'Newsletter-Abmeldungen');
const sheetBodies = () => calls.filter(c => c.host === 'sheets.googleapis.com').map(c => c.body).join('\n');

// An independent implementation of the token format, to make tokens the
// Worker would never issue (other secret, old consent version, ...).
const b64url = bytes => Buffer.from(bytes).toString('base64url');
async function signToken(secret, purpose, payload) {
  const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${purpose}.${body}`));
  return `${body}.${b64url(sig)}`;
}
const CONFIRM = 'mbs-newsletter-confirm-1';
const UNSUBSCRIBE = 'mbs-newsletter-unsubscribe-1';
const payloadFor = (overrides = {}) => {
  const s = Date.now() - 60_000;
  return { e: 'erika@example.org', l: 'en', s, v: NEWSLETTER_CONSENT_VERSION, x: s + CONFIRM_TTL_MS, ...overrides };
};

// ---- Confirm ---------------------------------------------------------------

test('a valid token and POST confirm write exactly one row with all values', async () => {
  const env = await makeEnv();
  const signedUp = Date.now() - 5 * 60_000;
  const token = await createConfirmToken(env, { email: 'erika@example.org', lang: 'de', now: signedUp });
  const { status, body } = await post(env, 'confirm', token);
  assert.equal(status, 200, JSON.stringify(body));
  assert.deepEqual(body, { ok: true });
  assert.equal(calls.sheetRows().length, 1);
  const [row] = subscribers();
  assert.equal(row[0], 'erika@example.org');
  assert.equal(row[1], munichTime(signedUp));
  assert.match(row[2], /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  assert.ok(row[2] >= row[1], 'confirmed after signup');
  assert.equal(row[3], 'de');
  assert.equal(row[4], NEWSLETTER_CONSENT_VERSION);
  assert.equal(String(row[5]).replace(/^'/, ''), await sha256Hex('erika@example.org'));
  assert.equal(calls.emails().length, 0, 'confirming sends no email');
});

test('confirming twice writes no second row', async () => {
  const env = await makeEnv();
  const token = await createConfirmToken(env, { email: 'erika@example.org', lang: 'en' });
  assert.equal((await post(env, 'confirm', token)).status, 200);
  const second = await post(env, 'confirm', token);
  assert.equal(second.status, 200);
  assert.equal(second.body.already, true);
  // A second signup of the same address (other case) is also already on the list.
  const other = await createConfirmToken(env, { email: 'Erika@Example.ORG', lang: 'en' });
  assert.equal((await post(env, 'confirm', other)).body.already, true);
  assert.equal(calls.sheetRows().length, 1);
  assert.equal(subscribers().length, 1);
});

test('confirming twice writes one row even when the hash starts with 0 and a digit', async () => {
  const env = await makeEnv();
  let email;
  for (let i = 0; !email; i++) if (/^0\d/.test(await sha256Hex(`p${i}@example.org`))) email = `p${i}@example.org`;
  const token = await createConfirmToken(env, { email, lang: 'en' });
  await post(env, 'confirm', token);
  assert.equal((await post(env, 'confirm', token)).body.already, true);
  assert.equal(subscribers().length, 1);
});

test('a GET on the confirm route confirms nothing', async () => {
  const env = await makeEnv();
  const token = await createConfirmToken(env, { email: 'erika@example.org', lang: 'en' });
  const res = await worker.fetch(new Request(`https://worker.example/newsletter/confirm?token=${token}`), env);
  assert.equal(res.status, 404);
  assert.equal(calls.length, 0);
});

test('an expired token fails with no row and no email', async () => {
  const env = await makeEnv();
  const token = await createConfirmToken(env, { email: 'erika@example.org', lang: 'en', now: Date.now() - CONFIRM_TTL_MS - 1000 });
  const { status, body } = await post(env, 'confirm', token);
  assert.equal(status, 410);
  assert.equal(body.error, 'expired');
  assert.equal(calls.length, 0);
});

test('a token is valid for 48 hours', async () => {
  const env = await makeEnv();
  const now = Date.now();
  const token = await createConfirmToken(env, { email: 'erika@example.org', lang: 'en', now });
  assert.equal((await readConfirmToken(env, token, now + CONFIRM_TTL_MS)).ok, true);
  assert.equal((await readConfirmToken(env, token, now + CONFIRM_TTL_MS + 1)).error, 'expired');
});

test('changing any single character of a token makes it fail', async () => {
  const env = await makeEnv();
  const token = await createConfirmToken(env, { email: 'erika@example.org', lang: 'en' });
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  for (let i = 0; i < token.length; i++) {
    if (token[i] === '.') continue;
    for (const c of [alphabet[(alphabet.indexOf(token[i]) + 1) % 64], alphabet[(alphabet.indexOf(token[i]) + 32) % 64]]) {
      const altered = token.slice(0, i) + c + token.slice(i + 1);
      assert.equal((await readConfirmToken(env, altered)).ok, false, `position ${i} -> ${c}`);
    }
  }
  const [body, sig] = token.split('.');
  for (const altered of [body, `${body}.`, `.${sig}`, `${body}.${sig}x`, `${body}x.${sig}`, `${body}.${sig}.${sig}`,
    `${body}==.${sig}`, token.slice(0, -1), ` ${token}`]) {
    assert.equal((await readConfirmToken(env, altered)).ok, false, altered);
  }
});

test('an altered token fails over HTTP with no row and no email (payload, signature)', async () => {
  const env = await makeEnv();
  const token = await createConfirmToken(env, { email: 'erika@example.org', lang: 'en' });
  const [body, sig] = token.split('.');
  // Another address in the payload, original signature.
  const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
  const swapped = `${b64url(Buffer.from(JSON.stringify({ ...payload, e: 'victim@example.org' })))}.${sig}`;
  // Later expiry in the payload, original signature.
  const extended = `${b64url(Buffer.from(JSON.stringify({ ...payload, x: payload.x + 1e9 })))}.${sig}`;
  // Original payload, another signature.
  const resigned = `${body}.${sig.slice(0, -2)}${sig.at(-2) === 'A' ? 'B' : 'A'}${sig.at(-1)}`;
  for (const altered of [swapped, extended, resigned, 'not-a-token', 'x'.repeat(2000)]) {
    const res = await post(env, 'confirm', altered);
    assert.equal(res.status, 400, altered.slice(0, 40));
    assert.equal(res.body.error, 'invalid_token');
  }
  assert.equal(calls.length, 0);
});

test('a token signed with another secret fails with no row and no email', async () => {
  const env = await makeEnv();
  const other = await makeEnv({ NEWSLETTER_SECRET: 'another-secret-that-is-long-enough-0123456789' });
  const token = await createConfirmToken(other, { email: 'erika@example.org', lang: 'en' });
  const { status, body } = await post(env, 'confirm', token);
  assert.equal(status, 400);
  assert.equal(body.error, 'invalid_token');
  assert.equal(calls.length, 0);
  // The independent implementation agrees with the Worker's own tokens.
  assert.equal((await post(env, 'confirm', await signToken(NEWSLETTER_SECRET, CONFIRM, payloadFor()))).status, 200);
});

test('a token with another consent text version fails with no row and no email', async () => {
  const env = await makeEnv();
  for (const v of ['2026-01-01', '', 'x'.repeat(30)]) {
    const token = await signToken(NEWSLETTER_SECRET, CONFIRM, payloadFor({ v }));
    const { status, body } = await post(env, 'confirm', token);
    assert.equal(status, 409, v);
    assert.equal(body.error, 'consent_version');
  }
  assert.equal(calls.length, 0);
});

test('signed tokens with broken contents fail', async () => {
  const env = await makeEnv();
  for (const p of [payloadFor({ e: 'not-an-address' }), payloadFor({ e: 'a@b.cd, c@d.ef' }), payloadFor({ l: 'fr' }),
    payloadFor({ x: Date.now() + 10 * CONFIRM_TTL_MS }), payloadFor({ s: 'yesterday' }), [1, 2]]) {
    const res = await post(env, 'confirm', await signToken(NEWSLETTER_SECRET, CONFIRM, p));
    assert.equal(res.body.error, 'invalid_token', JSON.stringify(p));
  }
  assert.equal(calls.length, 0);
});

test('a confirmation token cannot unsubscribe and an unsubscribe token cannot confirm', async () => {
  const env = await makeEnv();
  const confirm = await createConfirmToken(env, { email: 'erika@example.org', lang: 'en' });
  const unsubscribe = await createUnsubscribeToken(env, 'erika@example.org');
  assert.equal((await post(env, 'unsubscribe', confirm)).body.error, 'invalid_token');
  assert.equal((await post(env, 'confirm', unsubscribe)).body.error, 'invalid_token');
  assert.equal(calls.length, 0);
});

test('a missing token, a broken body and an oversized body are refused', async () => {
  const env = await makeEnv();
  assert.equal((await post(env, 'confirm', '')).status, 400);
  assert.equal((await post(env, 'confirm', null, { body: new URLSearchParams({ other: 'x' }) })).status, 400);
  const big = await post(env, 'confirm', null, { body: new URLSearchParams({ token: 'a'.repeat(10_000) }) });
  assert.equal(big.status, 413);
  const bigUnsubscribe = await post(env, 'unsubscribe', null, { body: new URLSearchParams({ token: 'a'.repeat(10_000) }) });
  assert.equal(bigUnsubscribe.status, 413);
  assert.equal(calls.length, 0);
});

test('when the Sheet cannot be read or written, confirming fails and says so', async () => {
  calls = stubFetch({ sheets: true });
  const env = await makeEnv();
  const token = await createConfirmToken(env, { email: 'erika@example.org', lang: 'en' });
  const { status, body } = await post(env, 'confirm', token);
  assert.equal(status, 502);
  assert.equal(body.error, 'delivery_failed');
  assert.equal(calls.emails().length, 0);
});

test('without NEWSLETTER_SECRET both token routes stay closed', async () => {
  const env = await makeEnv();
  const token = await createConfirmToken(env, { email: 'erika@example.org', lang: 'en' });
  const closed = await makeEnv({ NEWSLETTER_SECRET: 'short' });
  assert.equal((await post(closed, 'confirm', token)).status, 502);
  assert.equal((await post(closed, 'unsubscribe', token)).status, 502);
  assert.equal(calls.length, 0);
});

// ---- Full flow -------------------------------------------------------------

test('signup email link, then the button POST, gives one row', async () => {
  const env = await makeEnv();
  const res = await worker.fetch(submitRequest(forms.newsletter({ news_email: 'flow@example.org' })), env);
  assert.equal(res.status, 200);
  assert.equal(subscribers().length, 0);
  const link = calls.emails()[0].html.match(/href="([^"]*\/newsletter\/[^"]*)"/)[1].replace(/&amp;/g, '&');
  const token = new URL(link).hash.slice('#t='.length);
  assert.equal((await post(env, 'confirm', token)).status, 200);
  assert.equal(subscribers().length, 1);
  assert.equal(subscribers()[0][0], 'flow@example.org');
});

// ---- Unsubscribe and block list (D14) ---------------------------------------

test('unsubscribing writes the date and a hash, never the raw address', async () => {
  const env = await makeEnv();
  const token = await createUnsubscribeToken(env, 'Erika@Example.org');
  const { status, body } = await post(env, 'unsubscribe', token);
  assert.equal(status, 200, JSON.stringify(body));
  assert.equal(blockList().length, 1);
  const [date, hash] = blockList()[0];
  assert.match(date, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  assert.equal(String(hash).replace(/^'/, ''), await sha256Hex('erika@example.org'));
  assert.equal(blockList()[0].length, 2);
  assert.ok(!/erika/i.test(sheetBodies()), 'no raw address sent to Sheets');
  assert.equal(subscribers().length, 0);
  assert.equal(calls.emails().length, 0);
});

test('an altered unsubscribe token fails with no row', async () => {
  const env = await makeEnv();
  const token = await createUnsubscribeToken(env, 'erika@example.org');
  const [body, sig] = token.split('.');
  const swapped = `${b64url(Buffer.from(JSON.stringify({ e: 'victim@example.org' })))}.${sig}`;
  const flipped = `${body.slice(0, 3)}${body[3] === 'A' ? 'B' : 'A'}${body.slice(4)}.${sig}`;
  const other = await signToken('another-secret-that-is-long-enough-0123456789', UNSUBSCRIBE, { e: 'erika@example.org' });
  for (const altered of [swapped, flipped, `${body}.${sig.slice(0, -1)}`, other]) {
    const res = await post(env, 'unsubscribe', altered);
    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'invalid_token');
  }
  assert.equal(calls.length, 0);
});

test('the unsubscribe link helper builds a page link that never expires', async () => {
  const env = await makeEnv();
  const url = new URL(await unsubscribeUrl(env, 'Erika@Example.org', 'de'));
  assert.equal(url.origin + url.pathname, 'https://munich-business-society.com/newsletter/unsubscribe/');
  assert.equal(url.searchParams.get('lang'), 'de');
  const token = url.hash.slice('#u='.length);
  assert.deepEqual(await readUnsubscribeToken(env, token), { ok: true, email: 'erika@example.org' });
  assert.deepEqual(Object.keys(JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString())), ['e']);
  assert.equal(await unsubscribeUrl(env, 'erika@example.org', 'de'), url.href, 'one link per address');
});

test('a confirmation link sent before an unsubscribe is refused afterwards', async () => {
  const env = await makeEnv();
  const hash = await sha256Hex('erika@example.org');
  calls.seed(SHEET, 'Newsletter-Abmeldungen', [['Abgemeldet', 'Hash'], [munichTime(Date.now() - 60_000), hash]]);
  const old = await createConfirmToken(env, { email: 'erika@example.org', lang: 'en', now: Date.now() - 120_000 });
  const { status, body } = await post(env, 'confirm', old);
  assert.equal(status, 409);
  assert.equal(body.error, 'unsubscribed');
  assert.equal(subscribers().length, 0);
});

test('a fresh signup confirmed after unsubscribing is new consent', async () => {
  const env = await makeEnv();
  const t0 = Date.now() - 3 * 60 * 60_000;
  // Subscribed, then unsubscribed.
  await post(env, 'confirm', await createConfirmToken(env, { email: 'erika@example.org', lang: 'en', now: t0 }));
  calls.seed(SHEET, 'Newsletter', subscribers().map(r => [r[0], r[1], munichTime(t0 + 60_000), r[3], r[4], r[5]]));
  calls.seed(SHEET, 'Newsletter-Abmeldungen', [[munichTime(t0 + 120_000), await sha256Hex('erika@example.org')]]);
  // The old link is refused, and so is a new signup within the hour after the
  // unsubscribe (the October clock-change margin). A later one is accepted.
  assert.equal((await post(env, 'confirm', await createConfirmToken(env, { email: 'erika@example.org', lang: 'en', now: t0 }))).body.error, 'unsubscribed');
  const tooSoon = await createConfirmToken(env, { email: 'erika@example.org', lang: 'de', now: t0 + 30 * 60_000 });
  assert.equal((await post(env, 'confirm', tooSoon)).body.error, 'unsubscribed');
  const fresh = await createConfirmToken(env, { email: 'erika@example.org', lang: 'de', now: t0 + 2 * 60 * 60_000 });
  assert.deepEqual((await post(env, 'confirm', fresh)).body, { ok: true });
  assert.equal(subscribers().length, 2);
  // Confirming the fresh link again adds nothing.
  assert.equal((await post(env, 'confirm', fresh)).body.already, true);
  assert.equal(subscribers().length, 2);
});

test('dates read back from the Sheet as serial numbers are understood', async () => {
  const env = await makeEnv();
  const hash = await sha256Hex('erika@example.org');
  calls.seed(SHEET, 'Newsletter-Abmeldungen', [[munichSerial(Date.now() - 60_000), hash]]);
  const old = await createConfirmToken(env, { email: 'erika@example.org', lang: 'en', now: Date.now() - 120_000 });
  assert.equal((await post(env, 'confirm', old)).body.error, 'unsubscribed');
  assert.equal(cellSerial('2026-12-15 10:00:00'), munichSerial(Date.parse('2026-12-15T09:00:00Z')));
  assert.equal(cellSerial(46000.5), 46000.5);
  assert.equal(cellSerial('Abgemeldet'), null);
});

// ---- Rate limits and CORS --------------------------------------------------

for (const action of ['confirm', 'unsubscribe']) {
  test(`${action}: one IP is rate limited`, async () => {
    const env = await makeEnv();
    const token = action === 'confirm'
      ? await createConfirmToken(env, { email: 'erika@example.org', lang: 'en' })
      : await createUnsubscribeToken(env, 'erika@example.org');
    const statuses = [];
    let last;
    for (let i = 0; i < 20; i++) {
      last = await post(env, action, token, { ip: '203.0.113.200' });
      statuses.push(last.status);
    }
    assert.equal(statuses.filter(s => s === 200).length, configuredLimits().SUBMIT_IP_LIMITER);
    assert.equal(last.status, 429);
    assert.equal(last.body.error, 'rate_limited');
    assert.equal(last.headers.get('Retry-After'), '60');
  });

  test(`${action}: a missing limiter binding refuses the request`, async () => {
    const env = await makeEnv({ SUBMIT_IP_LIMITER: undefined });
    const token = await createUnsubscribeToken(env, 'erika@example.org');
    assert.equal((await post(env, action, token)).status, 429);
    assert.equal(calls.length, 0);
  });

  test(`${action}: CORS is the same as for /submit`, async () => {
    const env = await makeEnv();
    const allowed = await post(env, action, 'x');
    assert.equal(allowed.headers.get('Access-Control-Allow-Origin'), 'https://munich-business-society.com');
    const foreign = await post(env, action, 'x', { headers: { Origin: 'https://evil.example' } });
    assert.equal(foreign.headers.get('Access-Control-Allow-Origin'), null);
    const preflight = await worker.fetch(new Request(`https://worker.example/newsletter/${action}`, {
      method: 'OPTIONS', headers: { Origin: 'https://munich-business-society.com', 'Access-Control-Request-Method': 'POST' }
    }), env);
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), 'https://munich-business-society.com');
  });
}

// ---- Consent text version ---------------------------------------------------

function loadSiteWindow() {
  const window = {
    location: { hostname: 'localhost', search: '' },
    localStorage: { getItem() { return null; }, setItem() {} },
    matchMedia: () => ({ matches: false }),
    document: { documentElement: { classList: { add() {} } } }
  };
  window.window = window;
  vm.createContext(window);
  vm.runInContext(fs.readFileSync(new URL('../../screens/data.js', import.meta.url), 'utf8'), window);
  return window;
}

// The consent text the version stands for. When the text next to the
// checkbox changes, set a new NEWSLETTER_CONSENT_VERSION in
// src/lib/newsletter.js, screens/data.js and test/helpers.js, then put the new
// fingerprint here.
const CONSENT_TEXT_SHA256 = { '2026-12-15': '712421a7ad78a950d198055bee64cf757a07d78cc59004aa9ba239bb9665d794' };

test('the consent text version is the same on the site and in the Worker, and matches the text', async () => {
  const window = loadSiteWindow();
  assert.equal(window.MBS_NEWSLETTER_CONSENT_VERSION, NEWSLETTER_CONSENT_VERSION);
  assert.equal(helpers.NEWSLETTER_CONSENT_VERSION, NEWSLETTER_CONSENT_VERSION);
  const text = JSON.stringify(['en', 'de'].map(l => {
    const n = window.MBS_CONTENT[l].ui.newsletter;
    return [n.consent, n.consentLink, n.consentEnd];
  }));
  assert.equal(await sha256Hex(text), CONSENT_TEXT_SHA256[NEWSLETTER_CONSENT_VERSION],
    'The newsletter consent text changed: set a new consent version (see the comment above).');
});

test('the site has the confirmation and unsubscribe texts in both languages', () => {
  const { MBS_CONTENT } = loadSiteWindow();
  const keys = l => Object.keys(MBS_CONTENT[l].newsletterPage).sort();
  assert.deepEqual(keys('en'), keys('de'));
  for (const l of ['en', 'de']) {
    for (const [k, v] of Object.entries(MBS_CONTENT[l].newsletterPage)) assert.ok(typeof v === 'string' && v.trim(), `${l}.${k}`);
  }
  assert.notEqual(MBS_CONTENT.en.ui.newsletter.done, MBS_CONTENT.de.ui.newsletter.done);
  assert.match(MBS_CONTENT.en.ui.newsletter.done, /inbox/);
  assert.match(MBS_CONTENT.de.ui.newsletter.done, /Postfach/);
});

// ---- Logs ----------------------------------------------------------------------

test('newsletter failures are logged as events without address, token or provider text', async () => {
  const out = helpers.captureConsole();
  try {
    const env = await makeEnv();
    const token = await createConfirmToken(env, { email: helpers.LEAK_EMAIL, lang: 'en' });
    const unsubscribe = await createUnsubscribeToken(env, helpers.LEAK_EMAIL);
    calls = stubFetch({ sheets: true, resend: true });
    assert.equal((await post(env, 'confirm', token)).status, 502);
    assert.equal((await post(env, 'unsubscribe', unsubscribe)).status, 502);
    const signup = await worker.fetch(submitRequest(forms.newsletter({ news_email: helpers.LEAK_EMAIL }), { ip: freshIp() }), env);
    assert.equal(signup.status, 502);
    const closed = await makeEnv({ NEWSLETTER_SECRET: undefined });
    await post(closed, 'confirm', token);
    for (const line of out.lines()) {
      for (const secret of [helpers.LEAK_EMAIL, helpers.LEAK_TOKEN, token, unsubscribe, token.split('.')[1], NEWSLETTER_SECRET, '@']) {
        assert.ok(!line.includes(secret), line);
      }
    }
    assert.deepEqual(out.events().map(e => [e.event, e.route || e.form, e.code]), [
      ['newsletter_save_failed', '/newsletter/confirm', 'sheets_read_failed'],
      ['newsletter_save_failed', '/newsletter/unsubscribe', 'sheets_read_failed'],
      ['newsletter_email_failed', 'newsletter', 'resend_send_failed'],
      ['newsletter_not_configured', '/newsletter/confirm', 'newsletter_secret_missing']
    ]);
  } finally {
    out.restore();
  }
});

// ---- Optional name (board request, 20 Dec 2026) ------------------------------

async function signupAndConfirm(env, extra) {
  const res = await worker.fetch(submitRequest(forms.newsletter(extra), { ip: freshIp() }), env);
  const body = await res.json();
  if (res.status !== 200) return { status: res.status, body };
  const link = calls.emails().at(-1).html.match(/href="([^"]*\/newsletter\/[^"]*)"/)[1].replace(/&amp;/g, '&');
  const token = new URL(link).hash.slice('#t='.length);
  const confirmed = await post(env, 'confirm', token);
  return { status: confirmed.status, body: confirmed.body, row: subscribers().at(-1), token };
}

test('an optional name is stored in column G after the hash', async () => {
  const env = await makeEnv();
  const { status, row } = await signupAndConfirm(env, { news_email: 'name@example.org', news_name: '  Erika Mustermann ' });
  assert.equal(status, 200);
  assert.equal(row.length, 7);
  assert.equal(row[0], 'name@example.org');
  assert.equal(String(row[5]).replace(/^'/, ''), await sha256Hex('name@example.org'));
  assert.equal(row[6], 'Erika Mustermann');
});

test('without a name, column G stays empty', async () => {
  const env = await makeEnv();
  const { status, row } = await signupAndConfirm(env, { news_email: 'noname@example.org' });
  assert.equal(status, 200);
  assert.equal(row[6] ?? '', '');
});

test('a name that looks like a formula is stored as text', async () => {
  const env = await makeEnv();
  const { row } = await signupAndConfirm(env, { news_email: 'f@example.org', news_name: '=HYPERLINK("https://evil.example")' });
  assert.equal(row[6], `'=HYPERLINK("https://evil.example")`);
});

test('a name over 100 characters or with line breaks is refused before any email', async () => {
  for (const name of ['x'.repeat(101), 'Erika\r\nBcc: x@y.z', 'Erika\u0000']) {
    const env = await makeEnv();
    const before = calls.length;
    const res = await worker.fetch(submitRequest(forms.newsletter({ news_name: name }), { ip: freshIp() }), env);
    assert.equal(res.status, 400, JSON.stringify(name));
    assert.equal(calls.length, before, 'nothing sent');
  }
});

test('the name is not shown in the confirmation email text', async () => {
  const env = await makeEnv();
  await worker.fetch(submitRequest(forms.newsletter({ news_name: 'Zebulon Quux' }), { ip: freshIp() }), env);
  const html = calls.emails().at(-1).html;
  const link = html.match(/href="([^"]*\/newsletter\/[^"]*)"/)[1];
  assert.ok(!html.replace(link, '').includes('Zebulon'));
});

test('a long name with a long address still fits in a valid token', async () => {
  const env = await makeEnv();
  const email = `${'a'.repeat(60)}@${'b'.repeat(180)}.example`;
  const token = await createConfirmToken(env, { email, lang: 'de', name: '😀'.repeat(100) });
  const read = await readConfirmToken(env, token);
  assert.equal(read.ok, true);
  assert.equal(read.name, '😀'.repeat(100));
});

test('a signed token with a bad name is refused', async () => {
  const env = await makeEnv();
  for (const n of [42, 'x'.repeat(101), 'a\nb']) {
    const token = await signToken(NEWSLETTER_SECRET, CONFIRM, payloadFor({ n }));
    assert.equal((await readConfirmToken(env, token)).ok, false, JSON.stringify(n));
  }
  const ok = await signToken(NEWSLETTER_SECRET, CONFIRM, payloadFor());
  assert.equal((await readConfirmToken(env, ok)).name, '', 'old tokens without a name still work');
});
