// Signed links for the newsletter double opt-in and for unsubscribing.
//
// A token is   base64url(JSON payload) "." base64url(HMAC-SHA256 signature)
// signed with the NEWSLETTER_SECRET secret. The signed text starts with the
// token's purpose, so a confirmation token can never be used to unsubscribe
// and an unsubscribe token can never be used to confirm.
//
//   confirm      { e: address, l: 'de'|'en', s: signup time (ms), v: consent
//                  text version, x: expiry (ms), n: optional name }, valid for
//                  48 hours
//   unsubscribe  { e: address }, never expires, so the link in an old
//                  newsletter email keeps working
//
// The payload is signed, not encrypted: whoever has the link can read the
// address in it. The links are only sent to that address.

import { EMAIL_RE } from './validate.js';
import { sha256Hex } from './secure.js';

// The version of the consent text next to the newsletter checkbox
// (nl.consent in ../../../screens/data.js) and of the privacy notice it links
// to. The frontend sends window.MBS_NEWSLETTER_CONSENT_VERSION with every
// signup, and only the current version is accepted. When the consent wording
// changes, change the date in both places; test/newsletter.test.js fails until
// they match and the text fingerprint there is updated.
export const NEWSLETTER_CONSENT_VERSION = '2026-12-15';

export const CONFIRM_TTL_MS = 48 * 60 * 60 * 1000;
export const NEWSLETTER_TAB = 'Newsletter';
export const BLOCK_TAB = 'Newsletter-Abmeldungen';

const PURPOSE = { confirm: 'mbs-newsletter-confirm-1', unsubscribe: 'mbs-newsletter-unsubscribe-1' };
// Room for a 254-character address and a 100-character name of 4-byte characters.
const MAX_TOKEN_LENGTH = 1500;
// 32 signature bytes are 43 base64url characters.
const TOKEN_RE = /^([A-Za-z0-9_-]{1,1450})\.([A-Za-z0-9_-]{43})$/;

const utf8 = text => new TextEncoder().encode(text);

function toBase64Url(bytes) {
  let binary = '';
  for (const b of new Uint8Array(bytes)) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Returns null unless `text` is exactly the encoding of the bytes it decodes
// to, so two different strings can never carry the same signature or payload.
function fromBase64Url(text) {
  let binary;
  try {
    binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  } catch (e) {
    return null;
  }
  const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
  return toBase64Url(bytes) === text ? bytes : null;
}

export function secretConfigured(env) {
  return typeof env.NEWSLETTER_SECRET === 'string' && env.NEWSLETTER_SECRET.length >= 32;
}

function key(env) {
  if (!secretConfigured(env)) throw new Error('NEWSLETTER_SECRET is missing or shorter than 32 characters');
  return crypto.subtle.importKey('raw', utf8(env.NEWSLETTER_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function sign(env, purpose, payload) {
  const body = toBase64Url(utf8(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign('HMAC', await key(env), utf8(`${purpose}.${body}`));
  return `${body}.${toBase64Url(signature)}`;
}

// The payload object if the token is well formed and signed with this
// secret for this purpose, otherwise null.
async function verified(env, purpose, token) {
  if (typeof token !== 'string' || token.length > MAX_TOKEN_LENGTH) return null;
  const m = TOKEN_RE.exec(token);
  if (!m) return null;
  const signature = fromBase64Url(m[2]);
  const body = fromBase64Url(m[1]);
  if (!signature || !body) return null;
  const ok = await crypto.subtle.verify('HMAC', await key(env), signature, utf8(`${purpose}.${m[1]}`));
  if (!ok) return null;
  try {
    const payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
    return payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : null;
  } catch (e) {
    return null;
  }
}

// Also used for addresses read from a signed token. No list separators,
// markup characters or control characters: the address becomes a recipient.
export function validAddress(email) {
  return typeof email === 'string' && email.length <= 254 && EMAIL_RE.test(email)
    && !/[,;<>"\u0000-\u001f\u007f]/.test(email);
}

// The optional name from the signup form: at most 100 characters, no control
// characters. Only stored in the Sheet, never put into an email.
export const MAX_NAME_LENGTH = 100;
export function validName(name) {
  return typeof name === 'string' && [...name].length <= MAX_NAME_LENGTH && !/[\u0000-\u001f\u007f]/.test(name);
}

// Lower-cased, so "Erika@Example.org" and "erika@example.org" are one entry.
export function addressHash(email) {
  return sha256Hex(String(email).trim().toLowerCase());
}

export function createConfirmToken(env, { email, lang, name = '', now = Date.now() }) {
  const payload = {
    e: String(email).trim(),
    l: lang === 'de' ? 'de' : 'en',
    s: now,
    v: NEWSLETTER_CONSENT_VERSION,
    x: now + CONFIRM_TTL_MS
  };
  const n = String(name || '').trim();
  if (n) payload.n = n;
  return sign(env, PURPOSE.confirm, payload);
}

// { ok: true, email, lang, signedUpAt, version, name } or { ok: false, error } with
// error 'invalid_token', 'expired' or 'consent_version'.
export async function readConfirmToken(env, token, now = Date.now()) {
  const p = await verified(env, PURPOSE.confirm, token);
  if (!p || !validAddress(p.e) || !['de', 'en'].includes(p.l) || typeof p.v !== 'string'
    || !Number.isSafeInteger(p.s) || !Number.isSafeInteger(p.x) || p.x - p.s !== CONFIRM_TTL_MS
    || (p.n !== undefined && !validName(p.n))) {
    return { ok: false, error: 'invalid_token' };
  }
  if (now > p.x) return { ok: false, error: 'expired' };
  if (p.v !== NEWSLETTER_CONSENT_VERSION) return { ok: false, error: 'consent_version' };
  return { ok: true, email: p.e, lang: p.l, signedUpAt: p.s, version: p.v, name: p.n || '' };
}

export function createUnsubscribeToken(env, email) {
  return sign(env, PURPOSE.unsubscribe, { e: String(email).trim().toLowerCase() });
}

// { ok: true, email } or { ok: false, error: 'invalid_token' }.
export async function readUnsubscribeToken(env, token) {
  const p = await verified(env, PURPOSE.unsubscribe, token);
  if (!p || !validAddress(p.e)) return { ok: false, error: 'invalid_token' };
  return { ok: true, email: p.e };
}

// The website's address, without a trailing slash (SITE_URL in wrangler.toml).
function siteUrl(env) {
  const url = new URL(env.SITE_URL || 'https://munich-business-society.com');
  return url.origin;
}

// The token goes after "#", so it is not sent to the web server hosting the
// page (GitHub Pages) or written to its logs. Only the page script reads it.
export function confirmUrl(env, token, lang) {
  return `${siteUrl(env)}/newsletter/?lang=${lang === 'de' ? 'de' : 'en'}#t=${token}`;
}

// For future newsletter emails: one link per address, which never expires.
// The board's sending tool must put it in every newsletter email.
export async function unsubscribeUrl(env, email, lang) {
  const token = await createUnsubscribeToken(env, email);
  return `${siteUrl(env)}/newsletter/unsubscribe/?lang=${lang === 'de' ? 'de' : 'en'}#u=${token}`;
}
