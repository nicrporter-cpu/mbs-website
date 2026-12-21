import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { asPlainText, appendRow } from '../src/lib/sheets.js';
import { makeEnv, stubFetch } from './helpers.js';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

// Checklist E2.
test('formulas, phone numbers and leading zeros become plain text', () => {
  assert.equal(asPlainText('=IMPORTXML("http://x","//a")'), `'=IMPORTXML("http://x","//a")`);
  assert.equal(asPlainText('+49 151 000'), `'+49 151 000`);
  assert.equal(asPlainText('-1'), `'-1`);
  assert.equal(asPlainText('@SUM(A1)'), `'@SUM(A1)`);
  assert.equal(asPlainText("  'quoted"), `'  'quoted`);
  assert.equal(asPlainText('0151 000'), `'0151 000`);
  assert.equal(asPlainText('\t=1'), `'\t=1`);
  assert.equal(asPlainText('\r\n=1'), `'\r\n=1`);
  assert.equal(asPlainText('\u0000=1'), `'\u0000=1`);
  assert.equal(asPlainText('\u200b=1'), `'\u200b=1`);
  assert.equal(asPlainText('\u202e+1'), `'\u202e+1`);
  assert.equal(asPlainText('\uff1d1+1'), `'\uff1d1+1`);
  assert.equal(asPlainText('Erika'), 'Erika');
  assert.equal(asPlainText('a=1'), 'a=1');
  assert.equal(asPlainText(null), '');
});

test('appendRow sends every cell through asPlainText', async () => {
  const calls = stubFetch();
  const env = await makeEnv();
  await appendRow(env, 'sheet-x', 'Contact', ['2026-12-15 10:00:00', '=1+1', 'Erika']);
  const sheetCall = calls.find(c => c.host === 'sheets.googleapis.com');
  assert.match(sheetCall.path, /^\/v4\/spreadsheets\/sheet-x\/values\/Contact!A%3AZ:append$/);
  assert.deepEqual(calls.sheetRows()[0], ['2026-12-15 10:00:00', `'=1+1`, 'Erika']);
});

test('appendRow throws when Sheets answers with an error', async () => {
  stubFetch({ sheets: true });
  const env = await makeEnv();
  await assert.rejects(appendRow(env, 'sheet-x', 'Contact', ['a']));
});
