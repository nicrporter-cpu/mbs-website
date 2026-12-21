// Checklist B3: newsletter double opt-in, the signup step. Imports nothing but
// the Worker and the helpers, so it also runs against the code before B3.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { makeEnv, stubFetch, forms, submitRequest } from './helpers.js';

const realFetch = globalThis.fetch;
let calls;
beforeEach(() => { calls = stubFetch(); });
afterEach(() => { globalThis.fetch = realFetch; });

const send = async (env, data, opts) => {
  const res = await worker.fetch(submitRequest(data, opts), env);
  return { status: res.status, body: await res.json() };
};

const confirmLink = html => {
  const m = html.match(/href="([^"]*\/newsletter\/[^"]*)"/);
  return m && m[1].replace(/&amp;/g, '&');
};

test('an unconfirmed address never reaches the Sheet: one email to the address, no row', async () => {
  const env = await makeEnv();
  const { status, body } = await send(env, forms.newsletter({ news_email: 'erika@example.org' }));
  assert.equal(status, 200, JSON.stringify(body));
  assert.equal(calls.sheetRows().length, 0);
  assert.equal(calls.filter(c => c.host === 'sheets.googleapis.com').length, 0);
  const emails = calls.emails();
  assert.equal(emails.length, 1);
  assert.equal(emails[0].to, 'erika@example.org');
  assert.ok(!emails.some(e => e.to === env.NOTIFY_TO_EMAIL), 'no board notification');
});

test('the confirmation email links to the confirmation page, token after #', async () => {
  const env = await makeEnv();
  await send(env, forms.newsletter({ mbs_lang: 'de' }));
  const [email] = calls.emails();
  assert.equal(email.subject, 'Bitte bestätige deine Newsletter-Anmeldung');
  const url = new URL(confirmLink(email.html));
  assert.equal(url.origin, 'https://munich-business-society.com');
  assert.equal(url.pathname, '/newsletter/');
  assert.equal(url.searchParams.get('lang'), 'de');
  assert.match(url.hash, /^#t=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/);
  assert.equal(url.search.includes('erika'), false);
});

test('the confirmation email is in English for English visitors', async () => {
  const env = await makeEnv();
  await send(env, forms.newsletter({ mbs_lang: 'en' }));
  const [email] = calls.emails();
  assert.equal(email.subject, 'Please confirm your newsletter signup');
  assert.equal(new URL(confirmLink(email.html)).searchParams.get('lang'), 'en');
});

test('a signup with an old or missing consent text version is refused, nothing sent', async () => {
  const env = await makeEnv();
  for (const version of ['2020-01-01', '', undefined]) {
    const data = forms.newsletter();
    if (version === undefined) data.delete('news_consent_version');
    else data.set('news_consent_version', version);
    const { status, body } = await send(env, data, { ip: `198.51.100.${version ? version.length : 99}` });
    assert.equal(status, 409, String(version));
    assert.equal(body.error, 'consent_version');
  }
  assert.equal(calls.length, 0);
});

test('a signup without the consent box or with a bad address is refused, nothing sent', async () => {
  const env = await makeEnv();
  const noConsent = forms.newsletter();
  noConsent.delete('news_consent');
  assert.equal((await send(env, noConsent)).status, 400);
  assert.equal((await send(env, forms.newsletter({ news_email: 'a@b.c, x@example.org' }), { ip: '198.51.100.2' })).status, 400);
  assert.equal(calls.length, 0);
});

test('newsletter spam still gets a fake success and nothing is sent', async () => {
  const env = await makeEnv();
  const { status } = await send(env, forms.newsletter({ mbs_hp_field: 'bot' }));
  assert.equal(status, 200);
  assert.equal(calls.length, 0);
});

test('a failed confirmation email is reported to the visitor', async () => {
  calls = stubFetch({ resend: true });
  const env = await makeEnv();
  const { status, body } = await send(env, forms.newsletter());
  assert.equal(status, 502);
  assert.equal(body.error, 'delivery_failed');
  assert.equal(calls.sheetRows().length, 0);
});

test('without NEWSLETTER_SECRET no signup email goes out', async () => {
  const env = await makeEnv({ NEWSLETTER_SECRET: undefined });
  const { status } = await send(env, forms.newsletter());
  assert.equal(status, 502);
  assert.equal(calls.emails().length, 0);
});
