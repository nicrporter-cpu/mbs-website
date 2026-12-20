// Shared test helpers. Everything here is fake: no request leaves the machine,
// and fetch() throws for any host that isn't stubbed below.

import fs from 'node:fs';
import { format } from 'node:util';
import EVENTS from '../src/events.js';
import { budgetLimits, checkRequest, decide, utcDay } from '../src/lib/budget.js';

// The current consent text version, written out here on purpose: if it
// changes in src/lib/newsletter.js, test/newsletter.test.js says so.
export const NEWSLETTER_CONSENT_VERSION = '2026-12-15';

export const FILE_LINK_SECRET = 'test-file-link-secret-'.padEnd(48, 'x');
export const DECISION_SECRET = 'test-decision-secret-'.padEnd(48, 'y');
export const NEWSLETTER_SECRET = 'test-newsletter-secret-'.padEnd(48, 'z');

// The limits in wrangler.toml, so the tests use what production uses.
export function configuredLimits() {
  const toml = fs.readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  const limits = {};
  for (const block of toml.split('[[ratelimits]]').slice(1)) {
    const name = block.match(/name\s*=\s*"([^"]+)"/)[1];
    limits[name] = Number(block.match(/limit\s*=\s*(\d+)/)[1]);
  }
  for (const name of ['SUBMIT_IP_LIMITER', 'SUBMIT_EMAIL_LIMITER']) {
    if (!Number.isInteger(limits[name])) throw new Error(`wrangler.toml has no [[ratelimits]] entry for ${name}`);
  }
  return limits;
}

// A [vars] value from wrangler.toml, so tests can check what production uses.
export function configuredVar(name) {
  const toml = fs.readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  const vars = toml.split(/^\[vars\]\s*$/m)[1].split(/^\[/m)[0];
  const match = vars.match(new RegExp(`^${name}\\s*=\\s*"([^"]*)"`, 'm'));
  if (!match) throw new Error(`wrangler.toml [vars] has no ${name}`);
  return match[1];
}

// FILE_LINK_DAYS from wrangler.toml.
export function configuredLinkDays() {
  return configuredVar('FILE_LINK_DAYS');
}

// Behaves like a Cloudflare rate limiting binding within one location.
export function memoryLimiter(limit) {
  const counts = new Map();
  return {
    keys: [],
    async limit({ key }) {
      this.keys.push(key);
      const n = counts.get(key) || 0;
      if (n >= limit) return { success: false };
      counts.set(key, n + 1);
      return { success: true };
    }
  };
}

// Behaves like the EMAIL_BUDGET Durable Object namespace (src/lib/budget.js)
// with one instance, kept in a Map. Uses the same rule (decide) and the same
// checks as the real class; test/budget.test.js checks that both agree.
//   fail: true       every reserve() throws, as if the object were down
//   answer: value    every reserve() returns this value instead
// budget.clock() is the time it counts in; tests may replace it.
// budget.seed({ total: 90 }) sets today's counts; budget.count(key) reads one.
// budget.names: every idFromName() name; budget.requests: every reserve()
// request; budget.counts: the stored "day|key" entries.
export function memoryBudget(env, { fail = false, answer } = {}) {
  const counts = new Map();
  const budget = {
    counts,
    names: [],
    requests: [],
    clock: () => Date.now(),
    today: () => utcDay(budget.clock()),
    seed(values) {
      for (const [key, n] of Object.entries(values)) counts.set(`${budget.today()}|${key}`, n);
    },
    count: key => counts.get(`${budget.today()}|${key}`) || 0,
    idFromName(name) {
      budget.names.push(name);
      return { name };
    },
    get() {
      return stub;
    }
  };
  const stub = {
    async reserve(request) {
      budget.requests.push(structuredClone(request));
      if (fail) throw new Error(`budget object down for ${LEAK_EMAIL}`);
      if (answer !== undefined) return answer;
      const { pool, recipient } = checkRequest(request);
      const day = budget.today();
      for (const key of [...counts.keys()]) if (key.split('|')[0] < day) counts.delete(key);
      const recipientKey = recipient ? `to:${recipient}` : null;
      const verdict = decide(budgetLimits(env), pool, budget.count('total'), recipientKey ? budget.count(recipientKey) : null);
      if (verdict.ok) {
        for (const key of ['total', recipientKey].filter(Boolean)) counts.set(`${day}|${key}`, budget.count(key) + 1);
      }
      return verdict;
    },
    async prune() {
      budget.pruned = (budget.pruned || 0) + 1;
      if (fail) throw new Error(`budget object down for ${LEAK_EMAIL}`);
      const day = budget.today();
      let n = 0;
      for (const key of [...counts.keys()]) if (key.split('|')[0] < day) { counts.delete(key); n++; }
      return n;
    }
  };
  return budget;
}

// A Durable Object ctx whose ctx.storage.sql runs on Node's built-in SQLite
// (node:sqlite), enough for the EmailBudget class: exec() with bindings,
// toArray(), one(), rowsWritten and transactionSync(). Null if this Node has
// no node:sqlite. ctx.db is the database, for looking at the stored rows.
export async function sqliteCtx() {
  let DatabaseSync;
  try {
    ({ DatabaseSync } = await import('node:sqlite'));
  } catch (e) {
    return null;
  }
  const db = new DatabaseSync(':memory:');
  const sql = {
    exec(query, ...bindings) {
      const statement = db.prepare(query);
      const reads = /^\s*SELECT\b/i.test(query);
      const rows = reads ? statement.all(...bindings) : [];
      const rowsWritten = reads ? 0 : Number(statement.run(...bindings).changes);
      return {
        rowsWritten,
        toArray: () => rows.map(r => ({ ...r })),
        one() {
          if (rows.length !== 1) throw new Error('Expected exactly one row');
          return { ...rows[0] };
        }
      };
    }
  };
  const storage = {
    sql,
    transactionSync(fn) {
      db.exec('BEGIN');
      try {
        const result = fn();
        db.exec('COMMIT');
        return result;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    }
  };
  return { storage, db };
}

async function toBytes(body) {
  if (body instanceof Uint8Array) return body;
  return new Uint8Array(await new Response(body).arrayBuffer());
}

// Enough of an R2 bucket for the Worker: put, get, delete, list.
// opts.uploaded (a test-only put option) sets the object's upload date.
export function memoryBucket({ failPutAfter = Infinity, failList = false } = {}) {
  const objects = new Map();
  let puts = 0;
  return {
    objects,
    deleteCalls: [],
    async put(key, body, opts = {}) {
      if (puts++ >= failPutAfter) throw new Error('R2 put failed (test)');
      objects.set(key, {
        bytes: await toBytes(body), httpMetadata: opts.httpMetadata || {}, customMetadata: opts.customMetadata || {},
        uploaded: opts.uploaded || new Date()
      });
    },
    // Like R2: sorted keys, at most `limit` per page, then truncated + cursor.
    async list({ prefix = '', cursor, limit = 1000 } = {}) {
      if (failList) throw new Error('R2 list failed (test)');
      const keys = [...objects.keys()].filter(k => k.startsWith(prefix)).sort();
      const start = cursor ? Number(cursor) : 0;
      const page = keys.slice(start, start + limit);
      const truncated = start + limit < keys.length;
      return {
        objects: page.map(key => ({ key, size: objects.get(key).bytes.length, uploaded: objects.get(key).uploaded })),
        truncated,
        cursor: truncated ? String(start + limit) : undefined
      };
    },
    async get(key) {
      const o = objects.get(key);
      return o ? { body: o.bytes, httpMetadata: o.httpMetadata, customMetadata: o.customMetadata } : null;
    },
    async delete(keys) {
      this.deleteCalls.push([].concat(keys));
      for (const key of [].concat(keys)) objects.delete(key);
    }
  };
}

let serviceAccountB64;
async function fakeServiceAccount() {
  if (serviceAccountB64) return serviceAccountB64;
  const pair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true, ['sign', 'verify']);
  const pkcs8 = Buffer.from(await crypto.subtle.exportKey('pkcs8', pair.privateKey)).toString('base64');
  const pem = `-----BEGIN PRIVATE KEY-----\n${pkcs8.match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----\n`;
  const json = JSON.stringify({ client_email: 'test@example.iam.gserviceaccount.com', private_key: pem });
  serviceAccountB64 = Buffer.from(json).toString('base64');
  return serviceAccountB64;
}

export async function makeEnv(overrides = {}) {
  const limits = configuredLimits();
  const env = {
    NOTIFY_TO_EMAIL: 'board@example.org',
    ALLOWED_ORIGINS: 'https://munich-business-society.com',
    SPREADSHEET_ID: 'sheet-main',
    EVENTS_SPREADSHEET_ID: 'sheet-events',
    FROM_EMAIL: 'Test <no-reply@example.org>',
    RESEND_API_KEY: 're_test',
    FILE_LINK_SECRET,
    FILE_LINK_DAYS: configuredLinkDays(),
    DECISION_SECRET,
    NEWSLETTER_SECRET,
    SITE_URL: 'https://munich-business-society.com',
    GOOGLE_SERVICE_ACCOUNT_B64: await fakeServiceAccount(),
    UPLOADS: memoryBucket(),
    SUBMIT_IP_LIMITER: memoryLimiter(limits.SUBMIT_IP_LIMITER),
    SUBMIT_EMAIL_LIMITER: memoryLimiter(limits.SUBMIT_EMAIL_LIMITER),
    EMAIL_DAILY_LIMIT: configuredVar('EMAIL_DAILY_LIMIT'),
    EMAIL_DECISION_RESERVE: configuredVar('EMAIL_DECISION_RESERVE'),
    EMAIL_PER_RECIPIENT_DAILY: configuredVar('EMAIL_PER_RECIPIENT_DAILY'),
    ...overrides
  };
  // Pass EMAIL_BUDGET: undefined to test a missing binding.
  if (!Object.hasOwn(overrides, 'EMAIL_BUDGET')) env.EMAIL_BUDGET = memoryBudget(env);
  return env;
}

// Fake personal data and a fake secret that a provider's error might quote.
// Nothing the Worker logs or returns may contain them.
export const LEAK_EMAIL = 'leak.person@example.net';
export const LEAK_TOKEN = 'ya29.FAKE-LEAK-TOKEN-0123456789';
const leakyError = service => JSON.stringify({
  error: { message: `${service} rejected request for ${LEAK_EMAIL} with token ${LEAK_TOKEN}`, status: 'INTERNAL' }
});

// Replaces global fetch. fail: { resend: true, sheets: true, token: true }
// makes that service answer with an error; resendTo: 'a@b' fails only Resend
// calls to that address. Error bodies quote LEAK_EMAIL and LEAK_TOKEN.
// Returns the list of calls made.
//
// Sheets behaves like a small in-memory spreadsheet: appended rows are kept
// per Sheet and tab, and values:batchGet returns them. calls.seed() puts rows
// in first, calls.tab() returns what a tab holds. Other Sheets calls get {}.
export function stubFetch(fail = {}) {
  const calls = [];
  const tabs = new Map();
  const tabKey = (sheet, range) => `${sheet}/${decodeURIComponent(range).split('!')[0]}`;
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    const body = typeof init.body === 'string' ? init.body : '';
    calls.push({ host: u.host, path: u.pathname, method: init.method || 'GET', body });
    if (u.host === 'oauth2.googleapis.com') {
      return fail.token ? new Response(leakyError('oauth2'), { status: 400 }) : Response.json({ access_token: 'fake-token' });
    }
    if (u.host === 'sheets.googleapis.com') {
      if (fail.sheets) return new Response(leakyError('sheets'), { status: 500 });
      const append = u.pathname.match(/^\/v4\/spreadsheets\/([^/]+)\/values\/([^/]+):append$/);
      if (append) {
        const key = tabKey(append[1], append[2]);
        tabs.set(key, [...(tabs.get(key) || []), ...JSON.parse(body).values]);
        return Response.json({});
      }
      const batch = u.pathname.match(/^\/v4\/spreadsheets\/([^/]+)\/values:batchGet$/);
      if (batch) {
        const ranges = u.searchParams.getAll('ranges');
        return Response.json({ valueRanges: ranges.map(range => ({ range, values: tabs.get(tabKey(batch[1], range)) || [] })) });
      }
      // values.get of one column, e.g. Newsletter!F:F (used to find rows).
      const column = u.pathname.match(/^\/v4\/spreadsheets\/([^/]+)\/values\/([^/:]+)$/);
      if (column) {
        if (fail.sheetsFind) return new Response(leakyError('sheets'), { status: 500 });
        const [tab, cols] = decodeURIComponent(column[2]).split('!');
        const index = cols.split(':')[0].charCodeAt(0) - 65;
        const rows = tabs.get(`${column[1]}/${tab}`) || [];
        return Response.json({ range: `${tab}!${cols.split(':')[0]}1:${cols.split(':')[0]}${rows.length}`,
          values: rows.map(r => (r[index] === undefined ? [] : [r[index]])) });
      }
      // spreadsheets.get: every tab of this Sheet, ids by order.
      const meta = u.pathname.match(/^\/v4\/spreadsheets\/([^/:]+)$/);
      if (meta) {
        const names = [...tabs.keys()].filter(k => k.startsWith(`${meta[1]}/`)).map(k => k.slice(meta[1].length + 1));
        return Response.json({ sheets: names.map((title, i) => ({
          properties: { sheetId: 100 + i, title, gridProperties: { rowCount: 1000, frozenRowCount: 1 } }
        })) });
      }
      // batchUpdate: deleteDimension on rows, all or nothing.
      const update = u.pathname.match(/^\/v4\/spreadsheets\/([^/:]+):batchUpdate$/);
      if (update) {
        if (fail.sheetsDelete) return new Response(leakyError('sheets'), { status: 500 });
        const names = [...tabs.keys()].filter(k => k.startsWith(`${update[1]}/`));
        for (const r of JSON.parse(body).requests) {
          if (!r.deleteDimension) continue;
          const { sheetId, startIndex, endIndex } = r.deleteDimension.range;
          const key = names[sheetId - 100];
          const rows = tabs.get(key);
          rows.splice(startIndex, endIndex - startIndex);
        }
        return Response.json({});
      }
      return Response.json({});
    }
    if (u.host === 'api.resend.com') {
      const to = [].concat(JSON.parse(body).to);
      const failed = fail.resend || (fail.resendTo && to.includes(fail.resendTo));
      return failed ? new Response(leakyError('resend'), { status: fail.resendStatus || 500 }) : Response.json({ id: 'email_1' });
    }
    throw new Error(`Unexpected network call in a test: ${u.host}`);
  };
  calls.emails = () => calls.filter(c => c.host === 'api.resend.com').map(c => JSON.parse(c.body));
  calls.sheetRows = () => calls.filter(c => c.host === 'sheets.googleapis.com' && c.path.endsWith(':append'))
    .map(c => JSON.parse(c.body).values[0]);
  calls.seed = (sheet, tab, rows) => tabs.set(`${sheet}/${tab}`, rows.map(r => [...r]));
  calls.tab = (sheet, tab) => tabs.get(`${sheet}/${tab}`) || [];
  return calls;
}

// Records everything written to the console until restore() is called.
// lines(): every call as one formatted string; events(): the parsed JSON log
// lines from src/lib/log.js.
export function captureConsole() {
  const methods = ['log', 'info', 'warn', 'error', 'debug'];
  const saved = Object.fromEntries(methods.map(m => [m, console[m]]));
  const output = [];
  for (const m of methods) console[m] = (...args) => output.push({ level: m, text: format(...args) });
  return {
    output,
    lines: () => output.map(o => o.text),
    events: () => output.map(o => {
      try { return JSON.parse(o.text); } catch (e) { return { unstructured: o.text }; }
    }),
    restore: () => Object.assign(console, saved)
  };
}

export function fakeEvent(overrides = {}) {
  const ev = {
    id: 'test-event', iso: '2099-01-20', time: '18:30–21:00', location: 'Test Hall',
    access: 'all', registration: 'open',
    en: { title: 'Test Event' }, de: { title: 'Testevent' },
    ...overrides
  };
  EVENTS.splice(0, EVENTS.length, ev);
  return ev;
}

// ---- Fake files -----------------------------------------------------------

export const bytes = {
  pdf: () => new TextEncoder().encode('%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n'),
  jpg: () => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]),
  png: () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]),
  doc: () => new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]),
  docx: () => {
    const name = new TextEncoder().encode('word/document.xml');
    const out = new Uint8Array(30 + name.length + 4);
    out.set([0x50, 0x4b, 0x03, 0x04]);
    out.set(name, 30);
    return out;
  },
  html: () => new TextEncoder().encode('<!DOCTYPE html><html><body><script>alert(document.domain)</script></body></html>'),
  zip: () => new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0])
};

export const file = (data, name, type) => new File([data], name, { type });

// ---- Forms ----------------------------------------------------------------

export function formFrom(fields) {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) data.set(k, v);
  return data;
}

const meta = () => ({ mbs_rendered_at: String(Date.now() - 10_000), mbs_hp_field: '', mbs_lang: 'en' });

export const forms = {
  join: (extra = {}) => formFrom({
    formType: 'join', ...meta(), firstname: 'Erika', lastname: 'Mustermann', email: 'erika@example.org',
    university: 'Hochschule Fresenius', level: 'Master', studyprogram: 'Management', language: 'English',
    motivation: 'Test motivation', interests: 'Test interests',
    cv: file(bytes.pdf(), 'cv.pdf', 'application/pdf'),
    enrollment: file(bytes.png(), 'enrolment.png', 'image/png'),
    ...extra
  }),
  event: (extra = {}) => formFrom({
    formType: 'event', ...meta(), event_id: 'test-event', membership: 'Gast', firstname: 'Erika',
    lastname: 'Mustermann', email: 'erika@example.org', phone: '+49 151 0000000',
    university: 'Technische Universität München (TUM)', level: 'Bachelor', studyprogram: 'Informatik', semester: '3',
    ...extra
  }),
  contact: (extra = {}) => formFrom({
    formType: 'contact', ...meta(), firstname: 'Erika', lastname: 'Mustermann', email: 'erika@example.org',
    role: 'student', message: 'Hello', ...extra
  }),
  newsletter: (extra = {}) => formFrom({
    formType: 'newsletter', ...meta(), news_email: 'erika@example.org', news_consent: 'yes',
    news_consent_version: NEWSLETTER_CONSENT_VERSION, ...extra
  })
};

// POST /newsletter/confirm or /newsletter/unsubscribe, the way the page's
// button sends it (form encoded, no preflight).
export function tokenRequest(action, token, { ip = '203.0.113.7', headers = {}, body } = {}) {
  return new Request(`https://worker.example/newsletter/${action}`, {
    method: 'POST',
    body: body !== undefined ? body : new URLSearchParams({ token }),
    headers: { 'CF-Connecting-IP': ip, Origin: 'https://munich-business-society.com', ...headers }
  });
}

export function submitRequest(formData, { ip = '203.0.113.7', headers = {} } = {}) {
  return new Request('https://worker.example/submit', {
    method: 'POST',
    body: formData,
    headers: { 'CF-Connecting-IP': ip, Origin: 'https://munich-business-society.com', ...headers }
  });
}
