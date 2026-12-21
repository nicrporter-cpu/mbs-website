import { test } from 'node:test';
import assert from 'node:assert/strict';
import { looksLikeSpam } from '../src/lib/spam.js';
import { formFrom } from './helpers.js';

test('a normal submission is not spam', () => {
  assert.equal(looksLikeSpam(formFrom({ mbs_hp_field: '', mbs_rendered_at: String(Date.now() - 5000) })), false);
});

test('a filled honeypot is spam', () => {
  assert.equal(looksLikeSpam(formFrom({ mbs_hp_field: 'x', mbs_rendered_at: String(Date.now() - 5000) })), true);
});

test('a missing, broken or too recent timestamp is spam', () => {
  assert.equal(looksLikeSpam(formFrom({})), true);
  assert.equal(looksLikeSpam(formFrom({ mbs_rendered_at: 'abc' })), true);
  assert.equal(looksLikeSpam(formFrom({ mbs_rendered_at: String(Date.now()) })), true);
});
