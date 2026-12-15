// Checklist E3: form values are escaped in the board's notification emails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { joinNotification, contactNotification, newsletterNotification, eventNotification } from '../src/templates/notify.js';
import { formFrom, fakeEvent } from './helpers.js';

const evil = `<img src=x onerror="alert('x')">&"'`;

test('every field is escaped', () => {
  const data = formFrom({ firstname: evil, lastname: evil, email: evil, university: evil, level: evil,
    studyprogram: evil, language: evil, motivation: evil, interests: evil, role: evil, message: evil, news_email: evil });
  const files = { cv: { url: 'https://w.example/files/x', name: evil }, enrollment: null };
  for (const html of [joinNotification(data, files), contactNotification(data), newsletterNotification(data),
    eventNotification(data, fakeEvent(), 'sheet')]) {
    assert.ok(!html.includes('<img'), html);
    assert.ok(!html.includes('onerror="'), html);
  }
});
