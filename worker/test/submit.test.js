import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { makeEnv, stubFetch, forms, submitRequest, fakeEvent, configuredLimits, memoryBucket, file, bytes, FILE_LINK_SECRET } from './helpers.js';

const realFetch = globalThis.fetch;
let calls;
beforeEach(() => { calls = stubFetch(); fakeEvent(); });
afterEach(() => { globalThis.fetch = realFetch; });

const send = async (env, data, opts) => {
  const res = await worker.fetch(submitRequest(data, opts), env);
  return { status: res.status, body: await res.json(), headers: res.headers };
};

// The newsletter has its own flow (double opt-in), see newsletter-signup.test.js.
test('each form is accepted, written to its Sheet tab and emailed', async () => {
  for (const type of ['join', 'event', 'contact']) {
    const env = await makeEnv();
    calls = stubFetch();
    const { status, body } = await send(env, forms[type]({ email: `${type}@example.org` }));
    assert.equal(status, 200, `${type}: ${JSON.stringify(body)}`);
    assert.equal(calls.sheetRows().length, 1, type);
    assert.equal(calls.emails().length, 2, type); // notification + auto-reply
  }
});

test('a join application stores both files and links them in the row', async () => {
  const env = await makeEnv();
  await send(env, forms.join());
  assert.equal(env.UPLOADS.objects.size, 2);
  const row = calls.sheetRows()[0];
  assert.match(row[10], /^https:\/\/worker\.example\/files\/join%2F/);
});

// Checklist B4: the Sheet and the board's email carry one signed link per
// file, and never a secret that opens other files.
test('the Sheet row and the notification email hold signed links that open the files', async () => {
  const oldToken = 'test-file-token-'.padEnd(48, 'x');
  const env = await makeEnv({ ADMIN_FILE_TOKEN: oldToken }); // left over in production until deleted
  await send(env, forms.join());
  const row = calls.sheetRows()[0];
  const notification = calls.emails().find(e => e.to === env.NOTIFY_TO_EMAIL || (Array.isArray(e.to) && e.to.includes(env.NOTIFY_TO_EMAIL)));
  assert.ok(notification, 'notification email sent');
  const emailLinks = [...notification.html.matchAll(/href="([^"]*\/files\/[^"]*)"/g)]
    .map(m => m[1].replace(/&amp;/g, '&'));

  const everything = JSON.stringify(calls.map(c => c.body));
  assert.ok(!everything.includes(FILE_LINK_SECRET), 'secret absent from every outgoing request');
  assert.ok(!everything.includes(oldToken), 'old token absent from every outgoing request');
  assert.ok(!everything.includes('token='), 'no ?token= link');

  assert.deepEqual(emailLinks, [row[10], row[11]]);
  for (const url of [row[10], row[11]]) {
    assert.deepEqual([...new URL(url).searchParams.keys()], ['exp', 'sig']);
    const res = await worker.fetch(new Request(url), env);
    assert.equal(res.status, 200, url);
  }
  const cv = await worker.fetch(new Request(row[10]), env);
  assert.deepEqual(new Uint8Array(await cv.arrayBuffer()), bytes.pdf());
});

test('without FILE_LINK_SECRET a join application fails and stores nothing', async () => {
  const env = await makeEnv({ FILE_LINK_SECRET: undefined });
  const { status, body } = await send(env, forms.join());
  assert.equal(status, 502);
  assert.equal(body.error, 'delivery_failed');
  assert.equal(env.UPLOADS.objects.size, 0);
});

test('spam gets a fake success and nothing is sent', async () => {
  const env = await makeEnv();
  const { status } = await send(env, forms.contact({ mbs_hp_field: 'bot' }));
  assert.equal(status, 200);
  assert.equal(calls.length, 0);
});

// Checklist B2.
test('repeated newsletter requests are limited and stop sending email', async () => {
  const env = await makeEnv();
  const statuses = [];
  for (let i = 0; i < 60; i++) {
    statuses.push((await send(env, forms.newsletter({ news_email: 'victim@example.org' }))).status);
  }
  const accepted = statuses.filter(s => s === 200).length;
  const limited = statuses.filter(s => s === 429).length;
  assert.equal(accepted + limited, 60);
  assert.ok(accepted <= configuredLimits().SUBMIT_EMAIL_LIMITER, `accepted ${accepted}`);
  const toVictim = calls.emails().filter(e => e.to === 'victim@example.org').length;
  assert.equal(toVictim, accepted);
  assert.ok(calls.emails().length <= 2 * accepted);
});

test('one address can only receive a few auto-replies, even from many IPs', async () => {
  const env = await makeEnv();
  for (let i = 0; i < 20; i++) {
    await send(env, forms.contact({ email: 'Victim@Example.org ' }), { ip: `198.51.100.${i}` });
  }
  const toVictim = calls.emails().filter(e => String(e.to).toLowerCase().trim() === 'victim@example.org').length;
  assert.equal(toVictim, configuredLimits().SUBMIT_EMAIL_LIMITER);
});

test('one IP is limited across different addresses', async () => {
  const env = await makeEnv();
  const statuses = [];
  for (let i = 0; i < 20; i++) statuses.push((await send(env, forms.newsletter({ news_email: `p${i}@example.org` }))).status);
  assert.equal(statuses.filter(s => s === 200).length, configuredLimits().SUBMIT_IP_LIMITER);
  assert.equal(statuses.at(-1), 429);
});

test('a limited request gets 429, Retry-After and the rate_limited code', async () => {
  const env = await makeEnv();
  let last;
  for (let i = 0; i < 10; i++) last = await send(env, forms.newsletter());
  assert.equal(last.status, 429);
  assert.equal(last.body.error, 'rate_limited');
  assert.equal(last.headers.get('Retry-After'), '60');
});

test('a normal visitor can use two forms in a row', async () => {
  const env = await makeEnv();
  assert.equal((await send(env, forms.event())).status, 200);
  assert.equal((await send(env, forms.contact())).status, 200);
});

test('limiter keys hold no raw email address', async () => {
  const env = await makeEnv();
  await send(env, forms.newsletter({ news_email: 'private@example.org' }));
  assert.ok(env.SUBMIT_EMAIL_LIMITER.keys.length > 0);
  assert.ok(env.SUBMIT_EMAIL_LIMITER.keys.every(k => !k.includes('private')));
});

test('a missing limiter binding refuses the request instead of sending', async () => {
  const env = await makeEnv({ SUBMIT_IP_LIMITER: undefined });
  const { status } = await send(env, forms.newsletter());
  assert.equal(status, 429);
  assert.equal(calls.length, 0);
});

test('a failing limiter lets the request through', async () => {
  const broken = { async limit() { throw new Error('down'); } };
  const env = await makeEnv({ SUBMIT_IP_LIMITER: broken, SUBMIT_EMAIL_LIMITER: broken });
  assert.equal((await send(env, forms.contact())).status, 200);
});

// Checklist B11.
test('an oversized request body is refused with 413 before parsing', async () => {
  const env = await makeEnv();
  const big = new Uint8Array(22 * 1024 * 1024);
  big.set(bytes.pdf());
  const { status } = await send(env, forms.join({ cv: file(big, 'cv.pdf', 'application/pdf') }));
  assert.equal(status, 413);
  assert.equal(calls.length, 0);
});

test('a one-million-character message is refused and nothing is sent', async () => {
  const env = await makeEnv();
  const { status, body } = await send(env, forms.contact({ message: 'x'.repeat(1_000_000) }));
  assert.equal(status, 400);
  assert.equal(body.errors.message, 'too_long');
  assert.equal(calls.length, 0);
});

// Checklist B5.
test('an HTML file labelled as a PDF is refused and not stored', async () => {
  const env = await makeEnv();
  const { status, body } = await send(env, forms.join({ cv: file(bytes.html(), 'cv.pdf', 'application/pdf') }));
  assert.equal(status, 400);
  assert.equal(body.errors.cv, 'bad_type');
  assert.equal(env.UPLOADS.objects.size, 0);
});

// Checklist B10.
test('when storing a file fails, the applicant is told and nothing is kept', async () => {
  const env = await makeEnv({ UPLOADS: memoryBucket({ failPutAfter: 1 }) });
  const { status, body } = await send(env, forms.join());
  assert.equal(status, 502);
  assert.equal(body.error, 'delivery_failed');
  assert.equal(env.UPLOADS.objects.size, 0);
  assert.equal(calls.emails().length, 0);
  assert.equal(calls.sheetRows().length, 0);
});

test('when Sheet and notification both fail, the stored files are deleted', async () => {
  calls = stubFetch({ sheets: true, resend: true });
  const env = await makeEnv();
  const { status } = await send(env, forms.join());
  assert.equal(status, 502);
  assert.equal(env.UPLOADS.objects.size, 0);
});

test('event registration without a Sheet row fails and sends nothing', async () => {
  calls = stubFetch({ sheets: true });
  const env = await makeEnv();
  const { status } = await send(env, forms.event());
  assert.equal(status, 502);
  assert.equal(calls.emails().length, 0);
});

test('members-only and unknown events are refused', async () => {
  const env = await makeEnv();
  fakeEvent({ access: 'members' });
  assert.equal((await send(env, forms.event())).body.error, 'event_members_only');
  assert.equal((await send(env, forms.event({ event_id: 'nope' }), { ip: '203.0.113.9' })).body.error, 'event_unknown');
});

test('an unknown form type and a broken body are refused', async () => {
  const env = await makeEnv();
  assert.equal((await send(env, forms.contact({ formType: 'admin' }))).status, 400);
  const res = await worker.fetch(new Request('https://worker.example/submit', {
    method: 'POST', body: 'not a form', headers: { 'Content-Type': 'multipart/form-data; boundary=x', 'CF-Connecting-IP': '203.0.113.50' }
  }), env);
  assert.equal(res.status, 400);
});
