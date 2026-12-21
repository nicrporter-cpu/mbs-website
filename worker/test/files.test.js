import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storeJoinFiles, downloadName, FILE_KEY_RE } from '../src/lib/files.js';
import { memoryBucket, forms, FILE_LINK_SECRET, file, bytes } from './helpers.js';

const ID = '123e4567-e89b-42d3-a456-426614174000';
const TYPES = { cv: 'application/pdf', enrollment: 'image/png' };

test('stores both files with the detected type and a matching extension', async () => {
  const env = { UPLOADS: memoryBucket(), FILE_LINK_SECRET };
  const data = forms.join({ cv: file(bytes.pdf(), 'Lebenslauf.html', 'application/pdf') });
  const result = await storeJoinFiles(env, data, ID, TYPES, 'https://w.example');
  assert.equal(env.UPLOADS.objects.size, 2);
  assert.equal(result.cv.name, 'Lebenslauf.pdf');
  assert.match(result.cv.key, FILE_KEY_RE);
  assert.match(result.enrollment.key, FILE_KEY_RE);
  const stored = env.UPLOADS.objects.get(result.cv.key);
  assert.equal(stored.httpMetadata.contentType, 'application/pdf');
  assert.equal(stored.customMetadata.originalName, 'Lebenslauf.pdf');
});

test('deletes what was already stored when a later file fails', async () => {
  const env = { UPLOADS: memoryBucket({ failPutAfter: 1 }), FILE_LINK_SECRET };
  await assert.rejects(storeJoinFiles(env, forms.join(), ID, TYPES, 'https://w.example'));
  assert.equal(env.UPLOADS.objects.size, 0);
});

test('links are signed per file and hold no secret', async () => {
  const env = { UPLOADS: memoryBucket(), FILE_LINK_SECRET };
  const result = await storeJoinFiles(env, forms.join(), ID, TYPES, 'https://w.example');
  for (const f of [result.cv, result.enrollment]) {
    const url = new URL(f.url);
    assert.equal(url.pathname, `/files/${encodeURIComponent(f.key)}`);
    assert.deepEqual([...url.searchParams.keys()], ['exp', 'sig']);
    assert.ok(!f.url.includes(FILE_LINK_SECRET));
  }
  assert.notEqual(new URL(result.cv.url).searchParams.get('sig'), new URL(result.enrollment.url).searchParams.get('sig'));
});

test('without a usable FILE_LINK_SECRET nothing is stored', async () => {
  for (const secret of [undefined, '', 'too-short']) {
    const env = { UPLOADS: memoryBucket(), FILE_LINK_SECRET: secret };
    await assert.rejects(storeJoinFiles(env, forms.join(), ID, TYPES, 'https://w.example'));
    assert.equal(env.UPLOADS.objects.size, 0);
  }
});

test('downloadName keeps the name, fixes the extension and strips quotes', () => {
  assert.equal(downloadName('cv.final.html', 'application/pdf'), 'cv.final.pdf');
  assert.equal(downloadName('Lebenslauf_Müller', 'image/jpeg'), 'Lebenslauf_Müller.jpg');
  assert.equal(downloadName('a"b\\c/d.png', 'image/png'), 'abcd.png');
  assert.equal(downloadName('', 'application/pdf'), 'file.pdf');
});
