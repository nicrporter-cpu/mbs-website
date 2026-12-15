// Newsletter double opt-in (§ 7 UWG needs provable prior consent).
//
//   POST /submit (formType newsletter)  sends one email with a signed
//       confirmation link to the address typed in. Nothing is stored and the
//       board gets no email: until the address is confirmed, nobody has
//       agreed to anything.
//   POST /newsletter/confirm            body: token. Called by the button on
//       /newsletter/ (opening the link alone does nothing, because mail
//       scanners open links automatically). Appends one row to the
//       "Newsletter" tab.
//   POST /newsletter/unsubscribe        body: token. Called by the button on
//       /newsletter/unsubscribe/. Appends the date and a SHA-256 hash of the
//       address to the "Newsletter-Abmeldungen" tab.
//
// Tabs (see worker/README.md):
//   Newsletter               A address | B signed up | C confirmed |
//                            D language | E consent version | F address hash
//   Newsletter-Abmeldungen   A unsubscribed | B address hash
//
// The block list wins over every confirmation that is not newer than it: a
// confirmation link signed before the unsubscribe is refused, a fresh signup
// confirmed after it is new consent.

import { jsonResponse } from './lib/cors.js';
import { readFormData, BodyTooLarge } from './lib/body.js';
import { ipAllowed } from './lib/ratelimit.js';
import { appendRow, readRanges, sheetsToken } from './lib/sheets.js';
import { sendEmail } from './lib/email.js';
import { munichTime, munichSerial, cellSerial } from './lib/time.js';
import {
  NEWSLETTER_CONSENT_VERSION, NEWSLETTER_TAB, BLOCK_TAB, secretConfigured, validAddress, addressHash,
  createConfirmToken, readConfirmToken, readUnsubscribeToken, confirmUrl
} from './lib/newsletter.js';
import { newsletterConfirmEmail } from './templates/confirm.js';
import { LOG_EVENTS, logEvent, errorFields } from './lib/log.js';

// A token is at most 1 KB; the rest is room for form encoding.
const MAX_TOKEN_BODY_BYTES = 4096;

const STATUS = { invalid_token: 400, expired: 410, consent_version: 409, unsubscribed: 409 };

function rateLimited(request, env) {
  const response = jsonResponse({ ok: false, error: 'rate_limited' }, 429, request, env);
  response.headers.set('Retry-After', '60');
  return response;
}

// Called from handleSubmit after the spam check, validation and both rate
// limits have passed.
export async function handleNewsletterSignup(request, env, formData, lang) {
  const reply = (body, status) => jsonResponse(body, status, request, env);
  const email = String(formData.get('news_email') || '').trim();
  if (!validAddress(email)) return reply({ ok: false, errors: { news_email: 'invalid_email' } }, 400);
  if (!secretConfigured(env)) {
    logEvent(LOG_EVENTS.NEWSLETTER_NOT_CONFIGURED, { route: '/submit', code: 'newsletter_secret_missing' });
    return reply({ ok: false, error: 'delivery_failed' }, 502);
  }

  const token = await createConfirmToken(env, { email, lang });
  const message = newsletterConfirmEmail(lang, confirmUrl(env, token, lang));
  try {
    await sendEmail(env, { to: email, subject: message.subject, html: message.html });
  } catch (e) {
    // The email is the only thing that happens, so the visitor has to know.
    logEvent(LOG_EVENTS.NEWSLETTER_EMAIL_FAILED, { form: 'newsletter', ...errorFields(e) });
    return reply({ ok: false, error: 'delivery_failed' }, 502);
  }
  return reply({ ok: true }, 200);
}

// Rate limit, size cap and token format, shared by both token routes.
async function readToken(request, env, route) {
  if (!(await ipAllowed(env, request))) return { response: rateLimited(request, env) };
  let formData;
  try {
    formData = await readFormData(request, MAX_TOKEN_BODY_BYTES);
  } catch (e) {
    if (e instanceof BodyTooLarge) return { response: jsonResponse({ ok: false, error: 'too_large' }, 413, request, env) };
    return { response: jsonResponse({ ok: false, error: 'bad_request' }, 400, request, env) };
  }
  const token = formData.get('token');
  if (typeof token !== 'string' || !token) {
    return { response: jsonResponse({ ok: false, error: 'invalid_token' }, 400, request, env) };
  }
  if (!secretConfigured(env)) {
    logEvent(LOG_EVENTS.NEWSLETTER_NOT_CONFIGURED, { route, code: 'newsletter_secret_missing' });
    return { response: jsonResponse({ ok: false, error: 'delivery_failed' }, 502, request, env) };
  }
  return { token };
}

// A hash cell as text. Sheets may keep the apostrophe that marks a hash with a
// leading zero as text (see asPlainText in lib/sheets.js).
const hashCell = value => String(value ?? '').trim().replace(/^'/, '').toLowerCase();

// The latest date in timeCol among the rows whose hashCol holds this hash.
const latest = (rows, hash, hashCol, timeCol) => rows.reduce((max, row) => {
  if (!Array.isArray(row) || hashCell(row[hashCol]) !== hash) return max;
  const t = cellSerial(row[timeCol]);
  return t !== null && t > max ? t : max;
}, -Infinity);

export async function handleNewsletterConfirm(request, env) {
  const reply = (body, status) => jsonResponse(body, status, request, env);
  const route = '/newsletter/confirm';
  const { response, token } = await readToken(request, env, route);
  if (response) return response;

  const read = await readConfirmToken(env, token);
  if (!read.ok) return reply({ ok: false, error: read.error }, STATUS[read.error]);
  if (read.version !== NEWSLETTER_CONSENT_VERSION) return reply({ ok: false, error: 'consent_version' }, 409);
  if (!env.SPREADSHEET_ID) {
    logEvent(LOG_EVENTS.NEWSLETTER_NOT_CONFIGURED, { route, code: 'spreadsheet_id_missing' });
    return reply({ ok: false, error: 'delivery_failed' }, 502);
  }

  const hash = await addressHash(read.email);
  try {
    const accessToken = await sheetsToken(env);
    const [subscribers, blocked] = await readRanges(env, env.SPREADSHEET_ID,
      [`${NEWSLETTER_TAB}!A:F`, `${BLOCK_TAB}!A:B`], accessToken);
    const lastUnsubscribe = latest(blocked, hash, 1, 0);
    const lastConfirmation = latest(subscribers, hash, 5, 2);

    // Signed up before the latest unsubscribe: that consent was withdrawn.
    if (munichSerial(read.signedUpAt) <= lastUnsubscribe) return reply({ ok: false, error: 'unsubscribed' }, 409);
    // Confirmed after the latest unsubscribe: already on the list, no second row.
    if (lastConfirmation > lastUnsubscribe) return reply({ ok: true, already: true }, 200);

    await appendRow(env, env.SPREADSHEET_ID, NEWSLETTER_TAB, [
      read.email,
      munichTime(read.signedUpAt),
      munichTime(),
      read.lang,
      read.version,
      hash
    ], accessToken);
  } catch (e) {
    logEvent(LOG_EVENTS.NEWSLETTER_SAVE_FAILED, { route, ...errorFields(e) });
    return reply({ ok: false, error: 'delivery_failed' }, 502);
  }
  return reply({ ok: true }, 200);
}

export async function handleNewsletterUnsubscribe(request, env) {
  const reply = (body, status) => jsonResponse(body, status, request, env);
  const route = '/newsletter/unsubscribe';
  const { response, token } = await readToken(request, env, route);
  if (response) return response;

  const read = await readUnsubscribeToken(env, token);
  if (!read.ok) return reply({ ok: false, error: read.error }, STATUS[read.error]);
  if (!env.SPREADSHEET_ID) {
    logEvent(LOG_EVENTS.NEWSLETTER_NOT_CONFIGURED, { route, code: 'spreadsheet_id_missing' });
    return reply({ ok: false, error: 'delivery_failed' }, 502);
  }

  try {
    // Only the hash: the block list must not become another copy of the address.
    await appendRow(env, env.SPREADSHEET_ID, BLOCK_TAB, [munichTime(), await addressHash(read.email)]);
  } catch (e) {
    logEvent(LOG_EVENTS.NEWSLETTER_SAVE_FAILED, { route, ...errorFields(e) });
    return reply({ ok: false, error: 'delivery_failed' }, 502);
  }
  return reply({ ok: true }, 200);
}
