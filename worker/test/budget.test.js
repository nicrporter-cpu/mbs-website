// Daily email budget (src/lib/budget.js): the EmailBudget Durable Object on
// real SQLite, and how /submit, the newsletter signup and /event-decision use it.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { EmailBudget, budgetLimits, BUDGET_DEFAULTS, secondsUntilNextUtcDay } from '../src/lib/budget.js';
import { mailboxKey } from '../src/lib/ratelimit.js';
import { sha256Hex } from '../src/lib/secure.js';
import { LOG_EVENTS, logLine } from '../src/lib/log.js';
import {
  makeEnv, stubFetch, forms, submitRequest, fakeEvent, captureConsole, memoryBudget, memoryLimiter,
  configuredLimits, configuredVar, sqliteCtx, LEAK_EMAIL, DECISION_SECRET
} from './helpers.js';

const realFetch = globalThis.fetch;
let calls, out;
beforeEach(() => { calls = stubFetch(); fakeEvent(); out = captureConsole(); });
afterEach(() => { out.restore(); globalThis.fetch = realFetch; });

const DAY = Date.parse('2026-12-16T10:00:00Z');
const NEXT_DAY = Date.parse('2026-12-17T00:00:01Z');
const hashOf = async email => sha256Hex(mailboxKey(email));
const PROD = { EMAIL_DAILY_LIMIT: '100', EMAIL_DECISION_RESERVE: '10', EMAIL_PER_RECIPIENT_DAILY: '2' };

// ---- The Durable Object class on Node's SQLite ------------------------------

const ctxProbe = await sqliteCtx();
const noSqlite = ctxProbe ? false : 'node:sqlite is not available in this Node version';

async function realBudget(env = PROD, now = DAY) {
  const ctx = await sqliteCtx();
  const budget = new EmailBudget(ctx, env);
  budget.now = () => now;
  return { budget, ctx, rows: () => ctx.db.prepare('SELECT day, key, count FROM sent ORDER BY day, key').all().map(r => ({ ...r })) };
}

test('wrangler.toml sets the owner\'s numbers: 100 a day, 10 kept for decisions, 2 per mailbox', () => {
  assert.equal(configuredVar('EMAIL_DAILY_LIMIT'), '100');
  assert.equal(configuredVar('EMAIL_DECISION_RESERVE'), '10');
  assert.equal(configuredVar('EMAIL_PER_RECIPIENT_DAILY'), '2');
  assert.deepEqual(budgetLimits(PROD), { daily: 100, reserve: 10, perRecipient: 2 });
});

test('missing or invalid numbers fall back to the defaults; the reserve is never above the limit', () => {
  assert.deepEqual(budgetLimits({}), BUDGET_DEFAULTS);
  for (const bad of ['', 'abc', '-1', '1.5', '0x10', ' ', '9999999', null]) {
    assert.equal(budgetLimits({ EMAIL_DAILY_LIMIT: bad }).daily, 100, String(bad));
  }
  assert.equal(budgetLimits({ EMAIL_PER_RECIPIENT_DAILY: '0' }).perRecipient, 2);
  assert.deepEqual(budgetLimits({ EMAIL_DAILY_LIMIT: '5', EMAIL_DECISION_RESERVE: '50' }), { daily: 5, reserve: 5, perRecipient: 2 });
  assert.equal(budgetLimits({ EMAIL_DECISION_RESERVE: '0' }).reserve, 0);
});

test('the class: forms get 90 a day, decisions also the last 10, then nothing', { skip: noSqlite }, async () => {
  const { budget, rows } = await realBudget();
  for (let i = 0; i < 90; i++) assert.deepEqual(budget.reserve({ pool: 'shared' }), { ok: true }, `shared ${i}`);
  assert.deepEqual(budget.reserve({ pool: 'shared' }), { ok: false, reason: 'daily' });
  for (let i = 0; i < 10; i++) assert.deepEqual(budget.reserve({ pool: 'decision' }), { ok: true }, `decision ${i}`);
  assert.deepEqual(budget.reserve({ pool: 'decision' }), { ok: false, reason: 'daily' });
  assert.deepEqual(rows(), [{ day: '2026-12-16', key: 'total', count: 100 }]);
});

test('the class: decisions can use the whole limit when the forms sent nothing', { skip: noSqlite }, async () => {
  const { budget } = await realBudget();
  for (let i = 0; i < 100; i++) assert.equal(budget.reserve({ pool: 'decision' }).ok, true);
  assert.deepEqual(budget.reserve({ pool: 'decision' }), { ok: false, reason: 'daily' });
  assert.deepEqual(budget.reserve({ pool: 'shared' }), { ok: false, reason: 'daily' });
});

test('the class: 2 a day per mailbox; a refused request counts nothing', { skip: noSqlite }, async () => {
  const { budget, rows } = await realBudget();
  const erika = await hashOf('erika@example.org');
  assert.equal(budget.reserve({ pool: 'shared', recipient: erika }).ok, true);
  assert.equal(budget.reserve({ pool: 'shared', recipient: erika }).ok, true);
  assert.deepEqual(budget.reserve({ pool: 'shared', recipient: erika }), { ok: false, reason: 'recipient' });
  assert.equal(budget.reserve({ pool: 'shared', recipient: await hashOf('max@example.org') }).ok, true);
  assert.deepEqual(rows().map(r => [r.key, r.count]).sort(), [
    ['to:' + await hashOf('max@example.org'), 1], ['to:' + erika, 2], ['total', 3]
  ].sort());
});

test('the class: a new UTC day starts at zero and the old day\'s rows are deleted', { skip: noSqlite }, async () => {
  const { budget, rows } = await realBudget();
  const erika = await hashOf('erika@example.org');
  for (let i = 0; i < 90; i++) budget.reserve({ pool: 'shared' });
  budget.reserve({ pool: 'shared', recipient: erika });
  assert.equal(budget.reserve({ pool: 'shared', recipient: erika }).reason, 'daily');
  budget.now = () => Date.parse('2026-12-16T23:59:59Z');
  assert.equal(budget.reserve({ pool: 'shared' }).reason, 'daily', 'still the same UTC day');
  budget.now = () => NEXT_DAY;
  assert.deepEqual(budget.reserve({ pool: 'shared', recipient: erika }), { ok: true });
  assert.deepEqual(rows().map(r => r.day), ['2026-12-17', '2026-12-17']);
});

test('the class: prune() deletes earlier days only', { skip: noSqlite }, async () => {
  const { budget, rows } = await realBudget();
  budget.reserve({ pool: 'shared', recipient: await hashOf('erika@example.org') });
  assert.equal(budget.prune(), 0);
  budget.now = () => NEXT_DAY;
  assert.equal(budget.prune(), 2);
  assert.deepEqual(rows(), []);
});

test('the class stores hashes only and refuses anything else', { skip: noSqlite }, async () => {
  const { budget, rows } = await realBudget();
  for (const bad of [LEAK_EMAIL, mailboxKey(LEAK_EMAIL), 'to:abc', 'A'.repeat(64)]) {
    assert.throws(() => budget.reserve({ pool: 'shared', recipient: bad }), TypeError);
  }
  for (const pool of [undefined, 'all', 'reserve']) assert.throws(() => budget.reserve({ pool }), TypeError);
  assert.throws(() => budget.reserve(), TypeError);
  assert.deepEqual(rows(), []);
  budget.reserve({ pool: 'shared', recipient: await hashOf(LEAK_EMAIL) });
  for (const row of rows()) assert.match(row.key, /^(total|to:[0-9a-f]{64})$/);
  assert.ok(!JSON.stringify(rows()).includes('@'));
});

test('the class follows smaller numbers from its env', { skip: noSqlite }, async () => {
  const { budget } = await realBudget({ EMAIL_DAILY_LIMIT: '3', EMAIL_DECISION_RESERVE: '1', EMAIL_PER_RECIPIENT_DAILY: '1' });
  const h = await hashOf('a@example.org');
  assert.equal(budget.reserve({ pool: 'shared', recipient: h }).ok, true);
  assert.equal(budget.reserve({ pool: 'shared', recipient: h }).reason, 'recipient');
  assert.equal(budget.reserve({ pool: 'shared' }).ok, true);
  assert.equal(budget.reserve({ pool: 'shared' }).reason, 'daily');
  assert.equal(budget.reserve({ pool: 'decision' }).ok, true);
  assert.equal(budget.reserve({ pool: 'decision' }).reason, 'daily');
});

test('the test fake answers exactly like the class', { skip: noSqlite }, async () => {
  const env = { EMAIL_DAILY_LIMIT: '20', EMAIL_DECISION_RESERVE: '5', EMAIL_PER_RECIPIENT_DAILY: '2' };
  const { budget: real } = await realBudget(env);
  const fake = memoryBudget(env);
  const stub = fake.get(fake.idFromName('daily'));
  const hashes = await Promise.all(['a@x.org', 'b@x.org', 'c@x.org'].map(hashOf));
  let seed = 7;
  const rand = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let i = 0; i < 200; i++) {
    const now = DAY + Math.floor(i / 80) * 86_400_000; // three days
    real.now = () => now;
    fake.clock = () => now;
    const request = { pool: rand(4) === 0 ? 'decision' : 'shared', recipient: rand(2) ? hashes[rand(3)] : undefined };
    assert.deepEqual(await stub.reserve({ ...request }), real.reserve({ ...request }), `step ${i}`);
  }
});

// ---- The Worker with the fake budget -----------------------------------------

const send = async (env, data, ip = '203.0.113.9') => {
  const res = await worker.fetch(submitRequest(data, { ip }), env);
  return { status: res.status, body: await res.json(), headers: res.headers };
};
const decision = (env, n = 0) => worker.fetch(new Request('https://worker.example/event-decision', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${DECISION_SECRET}` },
  body: JSON.stringify({
    id: `123e4567-e89b-42d3-a456-${String(426614174000 + n).padStart(12, '0')}`, status: 'zugesagt', lang: 'de',
    email: `guest${n}@example.org`, previous: '', eventId: 'test-event'
  })
}), env);
const toBoard = env => calls.emails().filter(e => e.to === env.NOTIFY_TO_EMAIL);
const toVisitors = env => calls.emails().filter(e => e.to !== env.NOTIFY_TO_EMAIL);
const budgetLines = () => out.events().filter(e => e.event && e.event.startsWith('email_budget'));
// A new minute for the per-minute address limiter, which these tests are not about.
const nextMinute = env => { env.SUBMIT_EMAIL_LIMITER = memoryLimiter(configuredLimits().SUBMIT_EMAIL_LIMITER); };

// No log line may hold an address, part of one, or a hash of one.
async function assertNoAddressInLogs(addresses) {
  const secrets = [...addresses, ...addresses.map(mailboxKey), ...await Promise.all(addresses.map(hashOf)), '@'];
  for (const line of out.lines()) for (const s of secrets) assert.ok(!line.includes(s), `log line holds "${s}": ${line}`);
}

test('when the day\'s emails are used up, forms are still saved but send no email', async () => {
  for (const type of ['join', 'event', 'contact']) {
    calls = stubFetch();
    out.output.length = 0;
    const env = await makeEnv();
    env.EMAIL_BUDGET.seed({ total: 90 });
    const { status, body } = await send(env, forms[type]({ email: `${type}@example.org` }));
    assert.equal(status, 200, `${type}: ${JSON.stringify(body)}`);
    assert.deepEqual(body, { ok: true });
    assert.equal(calls.sheetRows().length, 1, `${type}: row saved`);
    if (type === 'join') assert.equal(env.UPLOADS.objects.size, 2, 'files kept');
    assert.equal(calls.emails().length, 0, `${type}: no email`);
    assert.deepEqual(budgetLines(), [
      { event: 'email_budget_exhausted', code: 'daily', form: type, mail: 'notification' },
      { event: 'email_budget_exhausted', code: 'daily', form: type, mail: 'auto_reply' }
    ]);
    assert.equal(env.EMAIL_BUDGET.count('total'), 90, 'nothing counted');
    await assertNoAddressInLogs([`${type}@example.org`]);
  }
});

test('with one email left, the board is notified and the auto-reply is skipped', async () => {
  const env = await makeEnv();
  env.EMAIL_BUDGET.seed({ total: 89 });
  assert.equal((await send(env, forms.contact())).status, 200);
  assert.equal(toBoard(env).length, 1);
  assert.equal(toVisitors(env).length, 0);
  assert.deepEqual(budgetLines(), [{ event: 'email_budget_exhausted', code: 'daily', form: 'contact', mail: 'auto_reply' }]);
});

test('one person gets at most 2 auto-replies a day, whatever the case or +tag', async () => {
  const env = await makeEnv();
  const variants = ['erika@example.org', 'Erika+join@Example.org', 'ERIKA+x@EXAMPLE.ORG'];
  for (const [i, email] of variants.entries()) {
    nextMinute(env);
    const { status } = await send(env, forms.contact({ email }), `198.51.100.${i}`);
    assert.equal(status, 200, email);
  }
  assert.equal(calls.sheetRows().length, 3, 'every message saved');
  assert.equal(toBoard(env).length, 3, 'the board hears of every message');
  assert.equal(toVisitors(env).length, 2, 'two auto-replies');
  assert.deepEqual(budgetLines(), [{ event: 'email_budget_exhausted', code: 'recipient', form: 'contact', mail: 'auto_reply' }]);

  // The newsletter confirmation counts for the same mailbox, and is refused.
  nextMinute(env);
  const news = await send(env, forms.newsletter({ news_email: 'erika+news@example.org' }), '198.51.100.50');
  assert.equal(news.status, 429);
  assert.deepEqual(news.body, { ok: false, error: 'daily_limit' });
  assert.equal(toVisitors(env).length, 2);

  // Someone else is not affected.
  nextMinute(env);
  await send(env, forms.join({ email: 'max@example.org' }), '198.51.100.60');
  assert.equal(toVisitors(env).length, 3);
  await assertNoAddressInLogs(variants);
});

test('the last 10 emails of the day are kept for confirmed and declined emails', async () => {
  const env = await makeEnv();
  env.EMAIL_BUDGET.seed({ total: 90 });
  await send(env, forms.contact());
  assert.equal(calls.emails().length, 0, 'forms are stopped at 90');
  for (let i = 0; i < 10; i++) assert.equal((await decision(env, i)).status, 200, `decision ${i}`);
  assert.equal(calls.emails().length, 10);
  const res = await decision(env, 10);
  assert.equal(res.status, 429);
  assert.deepEqual(await res.json(), { ok: false, error: 'email_limit' });
  assert.equal(calls.emails().length, 10, 'the 11th is not sent');
  assert.deepEqual(budgetLines().at(-1), { event: 'email_budget_exhausted', code: 'daily', route: '/event-decision', mail: 'decision' });
  assert.equal(env.EMAIL_BUDGET.count('total'), 100);
});

test('a newsletter signup gets daily_limit when the day\'s emails are used up', async () => {
  const env = await makeEnv();
  env.EMAIL_BUDGET.seed({ total: 90 });
  const { status, body, headers } = await send(env, forms.newsletter({ news_email: 'nina@example.org' }));
  assert.equal(status, 429);
  assert.deepEqual(body, { ok: false, error: 'daily_limit' });
  const retry = Number(headers.get('Retry-After'));
  assert.ok(retry >= 1 && retry <= 86400, String(retry));
  assert.equal(calls.length, 0, 'no email, no Sheet');
  assert.deepEqual(budgetLines(), [{ event: 'email_budget_exhausted', code: 'daily', form: 'newsletter', mail: 'confirmation' }]);
  await assertNoAddressInLogs(['nina@example.org']);
});

test('Retry-After counts to the next UTC midnight', () => {
  assert.equal(secondsUntilNextUtcDay(Date.parse('2026-12-16T23:59:00Z')), 60);
  assert.equal(secondsUntilNextUtcDay(Date.parse('2026-12-16T00:00:00Z')), 86400);
});

test('a new UTC day gives the forms their emails back', async () => {
  const env = await makeEnv();
  env.EMAIL_BUDGET.clock = () => DAY;
  env.EMAIL_BUDGET.seed({ total: 100, ['to:' + await hashOf('erika@example.org')]: 2 });
  await send(env, forms.contact());
  assert.equal(calls.emails().length, 0);
  env.EMAIL_BUDGET.clock = () => NEXT_DAY;
  nextMinute(env);
  await send(env, forms.contact(), '198.51.100.70');
  assert.equal(toBoard(env).length, 1);
  assert.equal(toVisitors(env).length, 1);
  assert.deepEqual([...env.EMAIL_BUDGET.counts.keys()].map(k => k.split('|')[0]), ['2026-12-17', '2026-12-17']);
});

test('without the budget binding every email is sent and an error is logged', async () => {
  const env = await makeEnv({ EMAIL_BUDGET: undefined });
  assert.equal((await send(env, forms.contact({ email: LEAK_EMAIL }))).status, 200);
  assert.equal(calls.emails().length, 2);
  assert.equal((await send(env, forms.newsletter({ news_email: 'nina@example.org' }), '198.51.100.80')).status, 200);
  assert.equal((await decision(env)).status, 200);
  assert.equal(calls.emails().length, 4);
  assert.deepEqual(budgetLines(), [
    { event: 'email_budget_failed', code: 'missing', form: 'contact', mail: 'notification' },
    { event: 'email_budget_failed', code: 'missing', form: 'contact', mail: 'auto_reply' },
    { event: 'email_budget_failed', code: 'missing', form: 'newsletter', mail: 'confirmation' },
    { event: 'email_budget_failed', code: 'missing', route: '/event-decision', mail: 'decision' }
  ]);
  assert.ok(out.output.filter(o => o.text.includes('email_budget')).every(o => o.level === 'error'));
  await assertNoAddressInLogs([LEAK_EMAIL, 'nina@example.org']);
});

test('a failing or confused budget object lets the email through and logs an error', async () => {
  for (const [opts, code] of [[{ fail: true }, 'error'], [{ answer: 'yes' }, 'bad_answer'], [{ answer: null }, 'bad_answer']]) {
    calls = stubFetch();
    out.output.length = 0;
    const env = await makeEnv();
    env.EMAIL_BUDGET = memoryBudget(env, opts);
    assert.equal((await send(env, forms.contact({ email: LEAK_EMAIL }))).status, 200);
    assert.equal((await decision(env)).status, 200);
    assert.equal(calls.emails().length, 3, code);
    const lines = budgetLines();
    assert.equal(lines.length, 3);
    for (const line of lines) {
      assert.equal(line.event, 'email_budget_failed');
      assert.equal(line.code, code);
      if (code === 'error') assert.equal(line.name, 'Error');
    }
    await assertNoAddressInLogs([LEAK_EMAIL]);
  }
});

test('the budget object gets one fixed name and hashes only, never an address', async () => {
  const env = await makeEnv();
  await send(env, forms.join({ email: 'Erika+cv@Example.org' }));
  nextMinute(env);
  await send(env, forms.newsletter({ news_email: 'nina+1@example.org' }), '198.51.100.90');
  await decision(env);
  assert.ok(env.EMAIL_BUDGET.names.every(n => n === 'daily'));
  assert.deepEqual(env.EMAIL_BUDGET.requests.map(r => r.pool), ['shared', 'shared', 'shared', 'decision']);
  assert.deepEqual(env.EMAIL_BUDGET.requests.map(r => r.recipient), [
    undefined, await hashOf('erika@example.org'), await hashOf('nina@example.org'), undefined
  ]);
  const stored = JSON.stringify([...env.EMAIL_BUDGET.counts.keys(), ...env.EMAIL_BUDGET.requests]);
  assert.ok(!stored.includes('@'), stored);
  assert.ok(!stored.toLowerCase().includes('erika') && !stored.includes('nina'), stored);
});

test('budget log lines keep only known values', () => {
  const line = JSON.parse(logLine(LOG_EVENTS.EMAIL_BUDGET_EXHAUSTED, {
    code: 'daily', form: 'contact', mail: LEAK_EMAIL, recipient: LEAK_EMAIL, route: LEAK_EMAIL
  }));
  assert.deepEqual(line, { event: 'email_budget_exhausted', code: 'daily', form: 'contact' });
  assert.deepEqual(JSON.parse(logLine(LOG_EVENTS.EMAIL_BUDGET_EXHAUSTED, { mail: 'auto_reply' })),
    { event: 'email_budget_exhausted', mail: 'auto_reply' });
});

// The counter's hashes of earlier days must go even on a day without emails,
// so the privacy notice can say "deleted by the following day at the latest".
test('the daily cron clears earlier days of the email counter, even with retention switched off', async () => {
  const env = await makeEnv({ RETENTION_ENABLED: 'false' });
  const budget = env.EMAIL_BUDGET;
  budget.clock = () => Date.parse('2026-12-14T20:00:00Z');
  budget.seed({ total: 5, ['to:' + 'a'.repeat(64)]: 2 });
  budget.clock = () => Date.parse('2026-12-15T03:17:00Z');
  const pending = [];
  worker.scheduled({ scheduledTime: Date.parse('2026-12-15T03:17:00Z'), cron: '17 3 * * *' }, env, { waitUntil: p => pending.push(p) });
  await Promise.all(pending);
  assert.equal(budget.pruned, 1);
  assert.equal(budget.counts.size, 0);
});

test('a failing email counter in the cron logs an error without the address', async () => {
  const env = await makeEnv({ RETENTION_ENABLED: 'false' });
  env.EMAIL_BUDGET = memoryBudget(env, { fail: true });
  const con = captureConsole();
  const pending = [];
  worker.scheduled({ scheduledTime: Date.now(), cron: '17 3 * * *' }, env, { waitUntil: p => pending.push(p) });
  await Promise.all(pending);
  con.restore();
  const out = con.lines().join('\n');
  assert.match(out, /"event":"email_budget_failed"/);
  assert.match(out, /"code":"error"/);
  assert.doesNotMatch(out, /leak\.person/);
});
