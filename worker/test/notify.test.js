// Checklist E3: form values are escaped in the board's notification emails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { joinNotification, contactNotification, eventNotification } from '../src/templates/notify.js';
import { formFrom, fakeEvent } from './helpers.js';
import { emailLayout } from '../src/templates/layout.js';

// The ICC layout's own logo is an <img>; only what is inside the frame counts.
const [PRE, POST] = emailLayout('\u0000', 'en').split('\u0000');
const inner = html => {
  assert.ok(html.startsWith(PRE) && html.endsWith(POST), html);
  return html.slice(PRE.length, html.length - POST.length);
};

const evil = `<img src=x onerror="alert('x')">&"'`;

test('every field is escaped', () => {
  const data = formFrom({ firstname: evil, lastname: evil, email: evil, university: evil, level: evil,
    studyprogram: evil, language: evil, motivation: evil, interests: evil, role: evil, message: evil });
  const files = { cv: { url: 'https://w.example/files/x', name: evil }, enrollment: null };
  for (const html of [joinNotification(data, files), contactNotification(data),
    eventNotification(data, fakeEvent(), 'sheet')].map(inner)) {
    assert.ok(!html.includes('<img'), html);
    assert.ok(!html.includes('onerror="'), html);
  }
});
