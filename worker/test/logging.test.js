// Error handling and log lines. Checklist E8 (no provider text, stack traces
// or paths in logs and responses) and F11 (one structured event per failure).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { LOG_EVENTS, logLine } from '../src/lib/log.js';
import { appendRow } from '../src/lib/sheets.js';
import { sendEmail } from '../src/lib/email.js';
import { signFileLink } from '../src/lib/filelink.js';
import {
  makeEnv, stubFetch, forms, submitRequest, fakeEvent, memoryBucket, captureConsole,
  LEAK_EMAIL, LEAK_TOKEN, FILE_LINK_SECRET, DECISION_SECRET, bytes
} from './helpers.js';

const realFetch = globalThis.fetch;
let out;
beforeEach(() => { stubFetch(); fakeEvent(); out = captureConsole(); });
afterEach(() => { out.restore(); globalThis.fetch = realFetch; });

const IP = '203.0.113.77';
const ALLOWED_FIELDS = ['event', 'status', 'code', 'name', 'limiter', 'form', 'route'];
// Text that would show a stack trace, a file path or a provider message.
const INTERNALS = /\bat\s+\S+\s*\(|\.js:\d+|file:\/\/|\/src\/|\/home\/|node_modules|Error:|googleapis|resend\.com|rejected request/;

const submit = async (env, data, opts = {}) => {
  const res = await worker.fetch(submitRequest(data, { ip: IP, ...opts }), env);
  return { status: res.status, text: await res.text() };
};

const decision = async (env, auth = `Bearer ${DECISION_SECRET}`) => {
  const res = await worker.fetch(new Request('https://worker.example/event-decision', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: auth } : {}) },
    body: JSON.stringify({
      id: '123e4567-e89b-42d3-a456-426614174000', status: 'zugesagt', lang: 'de',
      email: LEAK_EMAIL, previous: '', eventId: 'test-event'
    })
  }), env);
  return { status: res.status, text: await res.text() };
};

const KEY = 'join/123e4567-e89b-42d3-a456-426614174000/cv-0a1b2c3d-cv.pdf';
// A signed link for KEY (secret null: the bare path without exp and sig).
const fileUrl = (secret = FILE_LINK_SECRET) => secret === null
  ? Promise.resolve(`https://worker.example/files/${encodeURIComponent(KEY)}`)
  : signFileLink(secret, 'https://worker.example', KEY);
const getFile = async (env, secret) => worker.fetch(new Request(await fileUrl(secret)), env);

// Every console line is a structured event with allowed fields only, and holds
// none of the given private strings. Returns the event names in order.
function eventNames(secrets = []) {
  const all = [LEAK_EMAIL, LEAK_TOKEN, FILE_LINK_SECRET, DECISION_SECRET, IP, 'erika@example.org', '@', ...secrets];
  for (const line of out.lines()) {
    for (const s of all) assert.ok(!line.includes(s), `log line contains "${s}": ${line}`);
    assert.doesNotMatch(line, INTERNALS, line);
  }
  return out.events().map(e => {
    assert.ok(!e.unstructured, `unstructured log line: ${e.unstructured}`);
    assert.deepEqual(Object.keys(e).filter(k => !ALLOWED_FIELDS.includes(k)), [], JSON.stringify(e));
    assert.ok(Object.values(LOG_EVENTS).includes(e.event), e.event);
    return e.event;
  });
}

function assertCleanResponse(text) {
  assert.ok(!text.includes(LEAK_EMAIL), text);
  assert.ok(!text.includes(LEAK_TOKEN), text);
  assert.doesNotMatch(text, INTERNALS, text);
}

// ---- E8: provider text never reaches logs or responses ---------------------

test('Sheets and Resend error bodies reach neither the logs nor the response', async () => {
  for (const type of ['join', 'event', 'contact', 'newsletter']) {
    stubFetch({ sheets: true, resend: true });
    const env = await makeEnv();
    const { status, text } = await submit(env, forms[type]({ email: LEAK_EMAIL, news_email: LEAK_EMAIL }));
    assert.equal(status, 502, type);
    assertCleanResponse(text);
    assert.ok(out.lines().length > 0, `${type}: the failure was logged`);
    eventNames();
  }
});

test('a failed Google token exchange is logged by status only', async () => {
  stubFetch({ token: true });
  const env = await makeEnv();
  const { text } = await submit(env, forms.contact({ email: LEAK_EMAIL }));
  assertCleanResponse(text);
  assert.deepEqual(eventNames(), [LOG_EVENTS.SHEET_APPEND_FAILED]);
  assert.equal(out.events()[0].status, 400);
  assert.equal(out.events()[0].code, 'google_token_failed');
});

test('a broken service-account secret is not quoted in the log', async () => {
  const env = await makeEnv({ GOOGLE_SERVICE_ACCOUNT_B64: btoa('xFAKEKEY') });
  await submit(env, forms.contact());
  assert.deepEqual(eventNames(['FAKEKEY']), [LOG_EVENTS.SHEET_APPEND_FAILED]);
  assert.equal(out.events()[0].code, 'google_credentials_invalid');
});

test('a failed decision email is logged and answered without Resend text', async () => {
  stubFetch({ resend: true });
  const env = await makeEnv();
  const { status, text } = await decision(env);
  assert.equal(status, 502);
  assert.deepEqual(JSON.parse(text), { ok: false, error: 'email_failed' });
  assert.deepEqual(eventNames(), [LOG_EVENTS.DECISION_EMAIL_FAILED]);
  assert.equal(out.events()[0].status, 500);
});

test('Resend\'s daily limit still answers email_limit', async () => {
  stubFetch({ resend: true, resendStatus: 429 });
  const env = await makeEnv();
  const { status, text } = await decision(env);
  assert.equal(status, 429);
  assert.deepEqual(JSON.parse(text), { ok: false, error: 'email_limit' });
});

test('thrown provider errors carry a status and code, not the body', async () => {
  stubFetch({ sheets: true, resend: true });
  const env = await makeEnv();
  const sheet = await appendRow(env, 'sheet-x', 'Contact', ['a']).catch(e => e);
  const mail = await sendEmail(env, { to: LEAK_EMAIL, subject: 's', html: 'h' }).catch(e => e);
  for (const [e, code] of [[sheet, 'sheets_append_failed'], [mail, 'resend_send_failed']]) {
    assert.equal(e.status, 500);
    assert.equal(e.code, code);
    assert.ok(!e.message.includes(LEAK_EMAIL) && !e.message.includes(LEAK_TOKEN), e.message);
  }
});

test('an unexpected error is logged by class name, and the response says only server_error', async () => {
  const env = await makeEnv();
  const headers = new Headers({ Origin: 'https://munich-business-society.com' });
  const request = {
    method: 'POST',
    url: 'https://worker.example/submit',
    headers: {
      get(name) {
        if (name === 'CF-Connecting-IP') throw new TypeError(`boom ${LEAK_TOKEN} at /home/x/src/index.js:1`);
        return headers.get(name);
      }
    }
  };
  const res = await worker.fetch(request, env);
  const text = await res.text();
  assert.equal(res.status, 500);
  assert.deepEqual(JSON.parse(text), { ok: false, error: 'server_error' });
  assertCleanResponse(text);
  assert.deepEqual(eventNames(), [LOG_EVENTS.UNHANDLED_ERROR]);
  assert.deepEqual(out.events()[0], { event: 'unhandled_error', name: 'TypeError', route: '/submit' });
});

test('an unexpected error on /files is logged and answered with plain text', async () => {
  const env = await makeEnv({ UPLOADS: { async get() { throw new Error(`R2 down for ${LEAK_EMAIL}`); } } });
  const res = await getFile(env);
  assert.equal(res.status, 500);
  assert.equal(await res.text(), 'Server error');
  assert.deepEqual(eventNames(), [LOG_EVENTS.UNHANDLED_ERROR]);
});

// ---- F11: one event per failure, exactly when it happens --------------------

test('successful submissions log nothing', async () => {
  for (const type of ['join', 'event', 'contact', 'newsletter']) {
    const env = await makeEnv();
    assert.equal((await submit(env, forms[type]())).status, 200, type);
  }
  assert.deepEqual(out.output, []);
});

test('storage failure logs storage_failed', async () => {
  const env = await makeEnv({ UPLOADS: memoryBucket({ failPutAfter: 1 }) });
  await submit(env, forms.join());
  assert.deepEqual(eventNames(), [LOG_EVENTS.STORAGE_FAILED]);
  assert.equal(out.events()[0].form, 'join');
});

test('a failed cleanup after a storage failure logs storage_cleanup_failed too', async () => {
  const bucket = memoryBucket({ failPutAfter: 1 });
  bucket.delete = async () => { throw new Error('delete failed'); };
  const env = await makeEnv({ UPLOADS: bucket });
  await submit(env, forms.join());
  assert.deepEqual(eventNames(), [LOG_EVENTS.STORAGE_CLEANUP_FAILED, LOG_EVENTS.STORAGE_FAILED]);
});

test('Sheet failure logs sheet_append_failed only', async () => {
  stubFetch({ sheets: true });
  const env = await makeEnv();
  assert.equal((await submit(env, forms.contact())).status, 200);
  assert.deepEqual(eventNames(), [LOG_EVENTS.SHEET_APPEND_FAILED]);
  assert.deepEqual(out.events()[0], { event: 'sheet_append_failed', status: 500, code: 'sheets_append_failed', name: 'ProviderError', form: 'contact' });
  assert.equal(out.output[0].level, 'error');
});

test('a missing Sheet ID logs sheet_append_failed with not_configured', async () => {
  const env = await makeEnv({ EVENTS_SPREADSHEET_ID: '' });
  assert.equal((await submit(env, forms.event())).status, 502);
  assert.deepEqual(eventNames(), [LOG_EVENTS.SHEET_APPEND_FAILED]);
  assert.equal(out.events()[0].code, 'not_configured');
});

test('notification failure logs notify_email_failed only', async () => {
  stubFetch({ resendTo: 'board@example.org' });
  const env = await makeEnv();
  assert.equal((await submit(env, forms.contact())).status, 200);
  assert.deepEqual(eventNames(), [LOG_EVENTS.NOTIFY_EMAIL_FAILED]);
  assert.equal(out.events()[0].status, 500);
});

test('auto-reply failure logs auto_reply_failed only', async () => {
  stubFetch({ resendTo: LEAK_EMAIL });
  const env = await makeEnv();
  assert.equal((await submit(env, forms.contact({ email: LEAK_EMAIL }))).status, 200);
  assert.deepEqual(eventNames(), [LOG_EVENTS.AUTO_REPLY_FAILED]);
});

test('the IP limit logs rate_limited with the limiter name, not the IP', async () => {
  const env = await makeEnv();
  const statuses = [];
  for (let i = 0; i < 6; i++) statuses.push((await submit(env, forms.newsletter({ news_email: `p${i}@example.org` }))).status);
  assert.deepEqual(statuses, [200, 200, 200, 200, 200, 429]);
  assert.deepEqual(eventNames(env.SUBMIT_IP_LIMITER.keys), [LOG_EVENTS.RATE_LIMITED]);
  assert.deepEqual(out.events()[0], { event: 'rate_limited', limiter: 'SUBMIT_IP_LIMITER' });
  assert.equal(out.output[0].level, 'warn');
});

test('the address limit logs rate_limited with the limiter name, not the address or its hash', async () => {
  const env = await makeEnv();
  for (let i = 0; i < 3; i++) await submit(env, forms.contact({ email: LEAK_EMAIL }), { ip: `198.51.100.${i}` });
  const hashes = env.SUBMIT_EMAIL_LIMITER.keys.map(k => k.slice('to:'.length));
  assert.deepEqual(eventNames(hashes), [LOG_EVENTS.RATE_LIMITED]);
  assert.deepEqual(out.events()[0], { event: 'rate_limited', limiter: 'SUBMIT_EMAIL_LIMITER' });
});

test('a missing or failing limiter is logged', async () => {
  let env = await makeEnv({ SUBMIT_IP_LIMITER: undefined });
  await submit(env, forms.contact());
  assert.deepEqual(eventNames(), [LOG_EVENTS.RATE_LIMITER_MISSING]);
  out.output.length = 0;
  env = await makeEnv({ SUBMIT_EMAIL_LIMITER: { async limit() { throw new Error(`down ${LEAK_EMAIL}`); } } });
  await submit(env, forms.contact());
  assert.deepEqual(eventNames(), [LOG_EVENTS.RATE_LIMITER_FAILED]);
  assert.equal(out.events()[0].limiter, 'SUBMIT_EMAIL_LIMITER');
});

test('rejected file links log file_auth_rejected with a reason code, a valid link logs nothing', async () => {
  const env = await makeEnv();
  await env.UPLOADS.put(KEY, bytes.pdf(), { httpMetadata: { contentType: 'application/pdf' }, customMetadata: { originalName: 'cv.pdf' } });
  assert.equal((await getFile(env)).status, 200);
  assert.deepEqual(out.output, []);
  const wrong = `${LEAK_TOKEN}-guess`.padEnd(48, 'z');
  for (const secret of [null, wrong]) assert.equal((await getFile(env, secret)).status, 403);
  env.FILE_LINK_SECRET = '';
  assert.equal((await getFile(env, FILE_LINK_SECRET)).status, 403);
  assert.deepEqual(eventNames([wrong]), Array(3).fill(LOG_EVENTS.FILE_AUTH_REJECTED));
  assert.deepEqual(out.events().map(e => e.code), ['missing', 'bad_signature', 'not_configured']);
});

test('rejected decision credentials log decision_auth_rejected, the right one logs nothing', async () => {
  const env = await makeEnv();
  assert.equal((await decision(env)).status, 200);
  assert.deepEqual(out.output, []);
  const wrong = `Bearer ${LEAK_TOKEN}`;
  for (const auth of [null, wrong]) assert.equal((await decision(env, auth)).status, 401);
  assert.deepEqual(eventNames([LEAK_TOKEN]), [LOG_EVENTS.DECISION_AUTH_REJECTED, LOG_EVENTS.DECISION_AUTH_REJECTED]);
  assert.deepEqual(out.events().map(e => e.code), ['missing', 'mismatch']);
});

test('logLine keeps only checked fields and refuses unknown events', () => {
  const line = JSON.parse(logLine(LOG_EVENTS.SHEET_APPEND_FAILED, {
    status: 500, code: 'Contains Spaces', name: 'Error: x', email: LEAK_EMAIL, limiter: 'ip:203.0.113.1', form: 'admin'
  }));
  assert.deepEqual(line, { event: 'sheet_append_failed', status: 500 });
  assert.throws(() => logLine('something_else'));
});
