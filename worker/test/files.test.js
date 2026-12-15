import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storeJoinFiles, downloadName, FILE_KEY_RE } from '../src/lib/files.js';
import { memoryBucket, forms, FILE_TOKEN, file, bytes } from './helpers.js';

const ID = '123e4567-e89b-42d3-a456-426614174000';
const TYPES = { cv: 'application/pdf', enrollment: 'image/png' };

test('stores both files with the detected type and a matching extension', async () => {
  const env = { UPLOADS: memoryBucket() };
  const data = forms.join({ cv: file(bytes.pdf(), 'Lebenslauf.html', 'application/pdf') });
  const result = await storeJoinFiles(env, data, ID, TYPES, FILE_TOKEN, 'https://w.example');
  assert.equal(env.UPLOADS.objects.size, 2);
  assert.equal(result.cv.name, 'Lebenslauf.pdf');
  assert.match(result.cv.key, FILE_KEY_RE);
  assert.match(result.enrollment.key, FILE_KEY_RE);
  const stored = env.UPLOADS.objects.get(result.cv.key);
  assert.equal(stored.httpMetadata.contentType, 'application/pdf');
  assert.equal(stored.customMetadata.originalName, 'Lebenslauf.pdf');
});

test('deletes what was already stored when a later file fails', async () => {
  const env = { UPLOADS: memoryBucket({ failPutAfter: 1 }) };
  await assert.rejects(storeJoinFiles(env, forms.join(), ID, TYPES, FILE_TOKEN, 'https://w.example'));
  assert.equal(env.UPLOADS.objects.size, 0);
});

test('downloadName keeps the name, fixes the extension and strips quotes', () => {
  assert.equal(downloadName('cv.final.html', 'application/pdf'), 'cv.final.pdf');
  assert.equal(downloadName('Lebenslauf_Müller', 'image/jpeg'), 'Lebenslauf_Müller.jpg');
  assert.equal(downloadName('a"b\\c/d.png', 'image/png'), 'abcd.png');
  assert.equal(downloadName('', 'application/pdf'), 'file.pdf');
});
