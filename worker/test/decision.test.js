// POST /event-decision. Checklist E6.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { makeEnv, stubFetch, fakeEvent, DECISION_SECRET } from './helpers.js';

const realFetch = globalThis.fetch;
let calls, env;
beforeEach(async () => { calls = stubFetch(); fakeEvent(); env = await makeEnv(); });
afterEach(() => { globalThis.fetch = realFetch; });

const body = (extra = {}) => JSON.stringify({
  id: '123e4567-e89b-42d3-a456-426614174000', status: 'zugesagt', lang: 'de',
  email: 'erika@example.org', previous: '', eventId: 'test-event', ...extra
});
const post = (auth, data = body()) => worker.fetch(new Request('https://worker.example/event-decision', {
  method: 'POST', body: data, headers: { 'Content-Type': 'application/json', ...(auth === null ? {} : { Authorization: auth }) }
}), env);

test('the right secret sends one decision email', async () => {
  const res = await post(`Bearer ${DECISION_SECRET}`);
  assert.equal(res.status, 200);
  assert.equal(calls.emails().length, 1);
  assert.equal(calls.emails()[0].to, 'erika@example.org');
});

test('no, wrong or partial credentials get 401 and send nothing', async () => {
  for (const auth of [null, '', 'Bearer', 'Bearer wrong', DECISION_SECRET, `Bearer ${DECISION_SECRET}x`, `bearer ${DECISION_SECRET}`]) {
    const res = await post(auth);
    assert.equal(res.status, 401, String(auth));
    assert.deepEqual(await res.json(), { ok: false, error: 'unauthorized' });
  }
  assert.equal(calls.length, 0);
});

test('a secret shorter than 32 characters keeps the route closed', async () => {
  env.DECISION_SECRET = 'short';
  assert.equal((await post('Bearer short')).status, 401);
});

test('invalid fields are refused before any email', async () => {
  const auth = `Bearer ${DECISION_SECRET}`;
  assert.equal((await post(auth, body({ id: 'x' }))).status, 400);
  assert.equal((await post(auth, body({ status: 'offen' }))).status, 400);
  assert.equal((await post(auth, body({ email: 'a@b.de, c@d.de' }))).status, 400);
  assert.equal((await post(auth, body({ eventId: 'nope' }))).status, 409);
  assert.equal((await post(auth, 'not json')).status, 400);
  assert.equal(calls.length, 0);
});
