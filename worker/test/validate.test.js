import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate, MAX_LENGTH, MAX_FILE_BYTES } from '../src/lib/validate.js';
import { forms, file, bytes } from './helpers.js';

test('a complete form of each type passes', async () => {
  for (const type of ['join', 'event', 'contact', 'newsletter']) {
    const { valid, errors } = await validate(type, forms[type]());
    assert.equal(valid, true, `${type}: ${JSON.stringify(errors)}`);
  }
});

test('missing required fields are reported', async () => {
  const { valid, errors } = await validate('contact', forms.contact({ firstname: '', message: '   ' }));
  assert.equal(valid, false);
  assert.equal(errors.firstname, 'required');
  assert.equal(errors.message, 'required');
});

test('newsletter needs consent and a valid address', async () => {
  const data = forms.newsletter({ news_email: 'not-an-address' });
  data.delete('news_consent');
  const { errors } = await validate('newsletter', data);
  assert.equal(errors.news_consent, 'required');
  assert.equal(errors.news_email, 'invalid_email');
});

// Checklist B11: one character under and over each limit.
const LIMIT_CASES = [
  ['join', 'firstname'], ['join', 'lastname'], ['join', 'motivation'], ['join', 'interests'],
  ['contact', 'firstname'], ['contact', 'lastname'], ['contact', 'message'],
  ['event', 'firstname'], ['event', 'lastname']
];
for (const [type, field] of LIMIT_CASES) {
  test(`${type}.${field}: ${MAX_LENGTH[field]} characters pass, one more fails`, async () => {
    const max = MAX_LENGTH[field];
    const ok = await validate(type, forms[type]({ [field]: 'a'.repeat(max) }));
    assert.equal(ok.errors[field], undefined);
    const tooLong = await validate(type, forms[type]({ [field]: 'a'.repeat(max + 1) }));
    assert.equal(tooLong.errors[field], 'too_long');
  });
}

test('email length limit applies to every form', async () => {
  const at = '@example.org';
  const exact = 'a'.repeat(254 - at.length) + at;
  const over = 'a'.repeat(255 - at.length) + at;
  for (const [type, field] of [['join', 'email'], ['contact', 'email'], ['event', 'email'], ['newsletter', 'news_email']]) {
    assert.equal((await validate(type, forms[type]({ [field]: exact }))).errors[field], undefined, type);
    assert.equal((await validate(type, forms[type]({ [field]: over }))).errors[field], 'too_long', type);
  }
});

test('a one-million-character contact message is refused', async () => {
  const { valid, errors } = await validate('contact', forms.contact({ message: 'x'.repeat(1_000_000) }));
  assert.equal(valid, false);
  assert.equal(errors.message, 'too_long');
});

test('dropdown values must come from the allowed list, in either language', async () => {
  assert.equal((await validate('join', forms.join({ university: 'Andere Hochschule in München', level: 'Promotion', language: 'Deutsch' }))).valid, true);
  const bad = await validate('join', forms.join({ university: 'Evil U', level: 'x', studyprogram: 'y', language: 'z' }));
  assert.deepEqual(['university', 'level', 'studyprogram', 'language'].map(f => bad.errors[f]), ['invalid', 'invalid', 'invalid', 'invalid']);
  assert.equal((await validate('event', forms.event({ semester: '99' }))).errors.semester, 'invalid');
  assert.equal((await validate('contact', forms.contact({ role: 'admin' }))).errors.role, 'invalid');
});

test('a file sent in place of a text field is refused', async () => {
  const { errors } = await validate('contact', forms.contact({ message: file(bytes.pdf(), 'm.pdf', 'application/pdf') }));
  assert.equal(errors.message, 'invalid');
});

// Checklist B5.
test('accepts real PDF, JPG and PNG files and reports the detected type', async () => {
  for (const [kind, type] of [['pdf', 'application/pdf'], ['jpg', 'image/jpeg'], ['png', 'image/png']]) {
    const { valid, fileTypes } = await validate('join', forms.join({ enrollment: file(bytes[kind](), `e.${kind}`, type) }));
    assert.equal(valid, true, kind);
    assert.equal(fileTypes.enrollment, type);
  }
});

test('a CV must be a PDF: real Word files are refused (board decision)', async () => {
  const docx = await validate('join', forms.join({
    cv: file(bytes.docx(), 'cv.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
  }));
  assert.equal(docx.errors.cv, 'bad_type');
  const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]);
  const doc = await validate('join', forms.join({ cv: file(ole, 'cv.doc', 'application/msword') }));
  assert.equal(doc.errors.cv, 'bad_type');
  // A Word file renamed to .pdf is refused too: the bytes decide.
  const renamed = await validate('join', forms.join({ cv: file(bytes.docx(), 'cv.pdf', 'application/pdf') }));
  assert.equal(renamed.errors.cv, 'bad_type');
});

test('rejects an HTML file labelled as a PDF', async () => {
  const { errors } = await validate('join', forms.join({ cv: file(bytes.html(), 'cv.pdf', 'application/pdf') }));
  assert.equal(errors.cv, 'bad_type');
});

test('rejects a file with no type', async () => {
  const { errors } = await validate('join', forms.join({ cv: file(bytes.html(), 'cv', '') }));
  assert.equal(errors.cv, 'bad_type');
  const pdfNoType = await validate('join', forms.join({ enrollment: file(bytes.pdf(), 'e', '') }));
  assert.equal(pdfNoType.errors.enrollment, 'bad_type');
});

test('rejects a ZIP that is not a Word file, and an image as a CV', async () => {
  const zip = await validate('join', forms.join({
    cv: file(bytes.zip(), 'cv.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
  }));
  assert.equal(zip.errors.cv, 'bad_type');
  const img = await validate('join', forms.join({ cv: file(bytes.png(), 'cv.png', 'image/png') }));
  assert.equal(img.errors.cv, 'bad_type');
});

test('rejects a file over 10 MB', async () => {
  const big = new Uint8Array(MAX_FILE_BYTES + 1);
  big.set(bytes.pdf());
  const { errors } = await validate('join', forms.join({ cv: file(big, 'cv.pdf', 'application/pdf') }));
  assert.equal(errors.cv, 'too_large');
});

test('both uploads are required', async () => {
  const data = forms.join();
  data.delete('cv');
  data.set('enrollment', file(new Uint8Array(), 'empty.pdf', 'application/pdf'));
  const { errors } = await validate('join', data);
  assert.equal(errors.cv, 'required');
  assert.equal(errors.enrollment, 'required');
});
