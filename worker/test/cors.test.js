// CORS origins, using the ALLOWED_ORIGINS that production deploys. Checklist E9.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import worker from '../src/index.js';
import { makeEnv, stubFetch, forms, submitRequest, fakeEvent, configuredVar } from './helpers.js';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const PRODUCTION = 'https://munich-business-society.com';
const LOCAL = 'http://localhost:8765';

const productionEnv = () => makeEnv({ ALLOWED_ORIGINS: configuredVar('ALLOWED_ORIGINS') });
const preflight = (env, origin) => worker.fetch(new Request('https://worker.example/submit', {
  method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' }
}), env);

test('production config allows the site and not the local dev server', async () => {
  stubFetch();
  fakeEvent();
  const env = await productionEnv();
  for (const [origin, expected] of [[PRODUCTION, PRODUCTION], [LOCAL, null]]) {
    assert.equal((await preflight(env, origin)).headers.get('Access-Control-Allow-Origin'), expected, `OPTIONS ${origin}`);
    const res = await worker.fetch(submitRequest(forms.contact(), { headers: { Origin: origin } }), env);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), expected, `POST ${origin}`);
  }
});

test('production ALLOWED_ORIGINS lists only https origins', () => {
  for (const origin of configuredVar('ALLOWED_ORIGINS').split(',').map(o => o.trim())) {
    assert.match(origin, /^https:\/\/[a-z0-9.-]+$/, origin);
  }
});

test('.dev.vars.example sets the local origin for wrangler dev', () => {
  const example = fs.readFileSync(new URL('../.dev.vars.example', import.meta.url), 'utf8');
  assert.match(example, /^ALLOWED_ORIGINS=http:\/\/localhost:8765$/m);
});

test('Workers Logs keeps invocation logs off, so request URLs and IPs are not stored', () => {
  const toml = fs.readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  if (!/^\[observability\]/m.test(toml)) return;
  assert.match(toml, /^\[observability\.logs\][^[]*^invocation_logs\s*=\s*false\s*$/m);
  assert.match(toml, /^\[observability\][^[]*^redact_query_string\s*=\s*true\s*$/m);
});
