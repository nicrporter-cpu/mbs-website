// Required-field lists, hand-mirrored from the frontend. There is no
// automated way to keep these two lists in sync — if you change what's
// required in screens/RegisterScreen.jsx (REGISTER_ORDER), screens/JoinScreen.jsx (validateJoin/J.required in
// screens/data.js), screens/ContactScreen.jsx's onSubmit, or the Newsletter
// component in screens/_patches.jsx, update the matching entry here too.
// This file is the last line of defense (the browser's own validation can
// always be bypassed by calling the API directly), not the primary UX.
//
// The dropdown values live in ./options.js, which test/options.test.js keeps in
// step with screens/data.js. The length limits below match the maxLength
// attributes on the form fields.

import { UNIVERSITIES, LEVELS, LANGUAGES, STUDY_PROGRAMS, SEMESTERS, CONTACT_ROLES } from './options.js';
import { detectFileType } from './filetype.js';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const REQUIRED_FIELDS = {
  join: ['firstname', 'lastname', 'email', 'university', 'level', 'studyprogram', 'language', 'motivation', 'interests'],
  event: ['event_id', 'membership', 'firstname', 'lastname', 'email',
    'university', 'level', 'studyprogram', 'semester'],
  contact: ['firstname', 'lastname', 'email', 'message'],
  newsletter: ['news_email']
};

const EMAIL_FIELD = {
  join: 'email',
  event: 'email',
  contact: 'email',
  newsletter: 'news_email'
};

// Maximum length in characters for each free-text field.
export const MAX_LENGTH = {
  firstname: 100,
  lastname: 100,
  email: 254,
  news_email: 254,
  news_name: 100,
  phone: 25,
  motivation: 4000,
  interests: 4000,
  message: 5000
};

// Fields that must hold one of a fixed list of values.
const CHOICES = {
  join: { university: UNIVERSITIES, level: LEVELS, studyprogram: STUDY_PROGRAMS, language: LANGUAGES },
  event: { university: UNIVERSITIES, level: LEVELS, studyprogram: STUDY_PROGRAMS, semester: SEMESTERS, membership: ['Mitglied', 'Gast'] },
  contact: { role: CONTACT_ROLES },
  newsletter: {}
};

// Every text field each form may send. Anything longer than MAX_LENGTH, or
// than 200 characters for fields without their own limit, is refused.
const TEXT_FIELDS = {
  join: [...REQUIRED_FIELDS.join],
  event: [...REQUIRED_FIELDS.event, 'phone'],
  contact: [...REQUIRED_FIELDS.contact, 'role'],
  newsletter: ['news_email', 'news_name', 'news_consent', 'news_consent_version']
};

export const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB, see plan's open question 6
// The CV is PDF only (board decision, December 2026: Word files can carry
// macros and hidden content). The type is taken from the file's bytes, see
// filetype.js, which still recognises Word so such files are refused by name.
const ALLOWED_TYPES = {
  cv: ['application/pdf'],
  enrollment: ['application/pdf', 'image/jpeg', 'image/png']
};

// Checks one upload. Returns { error } or { type }, where type is the content
// type found in the file's bytes, which is what gets stored.
async function checkFile(file, field) {
  if (!file || typeof file !== 'object' || !file.size) return { error: 'required' };
  if (file.size > MAX_FILE_BYTES) return { error: 'too_large' };
  const allowed = ALLOWED_TYPES[field];
  if (!file.type || !allowed.includes(file.type)) return { error: 'bad_type' };
  const detected = await detectFileType(file);
  if (!detected || !allowed.includes(detected)) return { error: 'bad_type' };
  return { type: detected };
}

// Returns { valid, errors, fileTypes }. fileTypes holds the detected content
// type of each Join upload.
export async function validate(formType, formData) {
  const errors = {};
  const fileTypes = {};
  const required = REQUIRED_FIELDS[formType];
  if (!required) {
    return { valid: false, errors: { formType: 'Unknown form type.' }, fileTypes };
  }
  const value = name => {
    const v = formData.get(name);
    return typeof v === 'string' ? v.trim() : '';
  };

  for (const field of required) {
    if (!value(field)) errors[field] = 'required';
  }

  for (const field of TEXT_FIELDS[formType]) {
    const raw = formData.get(field);
    if (raw !== null && typeof raw !== 'string') errors[field] = 'invalid';
    else if (raw && raw.length > (MAX_LENGTH[field] || 200)) errors[field] = 'too_long';
  }

  for (const [field, list] of Object.entries(CHOICES[formType])) {
    if (value(field) && !errors[field] && !list.includes(value(field))) errors[field] = 'invalid';
  }

  const emailField = EMAIL_FIELD[formType];
  const email = value(emailField);
  if (email && !errors[emailField] && !EMAIL_RE.test(email)) errors[emailField] = 'invalid_email';
  // The address becomes a recipient and a reply-to. EMAIL_RE only sees the
  // trimmed value, so line breaks or other control characters before or after
  // it (such as "\r\nBcc:x@y.z") are refused here.
  if (email && !errors[emailField] && /[\u0000-\u001f\u007f]/.test(formData.get(emailField))) errors[emailField] = 'invalid_email';
  // Brackets, quotes, commas and semicolons belong to display names and
  // address lists, never to the single address a person types in.
  if (email && !errors[emailField] && /[,;<>"]/.test(email)) errors[emailField] = 'invalid_email';

  if (formType === 'newsletter' && !formData.get('news_consent')) errors.news_consent = 'required';
  // The optional name: no line breaks or other control characters.
  if (formType === 'newsletter' && !errors.news_name && /[\u0000-\u001f\u007f]/.test(String(formData.get('news_name') || ''))) errors.news_name = 'invalid';

  // Whether the event exists and is open is checked in lib/events.js.
  if (formType === 'event') {
    if (!/^[a-z0-9-]{1,60}$/.test(value('event_id'))) errors.event_id = 'invalid';
    if (value('phone') && !/^[+(\d][\d\s()\/.-]{5,24}$/.test(value('phone'))) errors.phone = 'invalid';
  }

  if (formType === 'join') {
    // Both uploads are required. An empty file input arrives as a size-0 File
    // (or not at all), so check for real content rather than mere presence.
    for (const field of ['cv', 'enrollment']) {
      const result = await checkFile(formData.get(field), field);
      if (result.error) errors[field] = result.error;
      else fileTypes[field] = result.type;
    }
  }

  return { valid: Object.keys(errors).length === 0, errors, fileTypes };
}
