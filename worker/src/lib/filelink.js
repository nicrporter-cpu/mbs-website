// Signed download links for uploaded files (GET /files/:key).
//
// A link looks like /files/<key>?exp=<unix seconds>&sig=<signature>, where the
// signature is base64url(HMAC-SHA256(FILE_LINK_SECRET, "files:" + key + ":" + exp)).
// It binds the exact key and expiry, so a link opens one file until it expires
// and holds no secret that opens any other file. Rotating FILE_LINK_SECRET
// invalidates every link at once.
//
// Used by the Worker (lib/files.js signs, index.js verifies) and by
// scripts/sign-file-link.mjs, which runs in Node. Web Crypto only.

import { safeEqual } from './secure.js';

export const DEFAULT_LINK_DAYS = 183;
export const MAX_LINK_DAYS = 3650;
export const MIN_SECRET_LENGTH = 32;
const DAY = 86400;

const EXP_RE = /^[1-9][0-9]{0,11}$/;
const SIG_RE = /^[A-Za-z0-9_-]{43}$/; // 32 bytes, base64url without padding

// FILE_LINK_DAYS from wrangler.toml. Anything that isn't a whole number of
// days between 1 and MAX_LINK_DAYS falls back to the default.
export function linkDays(value) {
  const text = String(value ?? '').trim();
  if (!/^[0-9]{1,4}$/.test(text)) return DEFAULT_LINK_DAYS;
  const days = Number(text);
  return days >= 1 && days <= MAX_LINK_DAYS ? days : DEFAULT_LINK_DAYS;
}

export function secretUsable(secret) {
  return typeof secret === 'string' && secret.length >= MIN_SECRET_LENGTH;
}

function base64url(bytes) {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function fileLinkSignature(secret, key, exp) {
  const cryptoKey = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(`files:${key}:${exp}`));
  return base64url(new Uint8Array(mac));
}

// Returns the full link for one file. baseUrl is the Worker's origin.
export async function signFileLink(secret, baseUrl, key, { days = DEFAULT_LINK_DAYS, now = Date.now() } = {}) {
  if (!secretUsable(secret)) throw new Error('FILE_LINK_SECRET is missing or shorter than 32 characters');
  const exp = Math.floor(now / 1000) + linkDays(days) * DAY;
  const sig = await fileLinkSignature(secret, key, String(exp));
  return `${baseUrl}/files/${encodeURIComponent(key)}?exp=${exp}&sig=${sig}`;
}

// Checks the exp and sig of a request for `key` (already decoded).
// Returns { ok: true } or { ok: false, reason }. The reason is for logs only;
// the caller answers every failure the same way.
export async function verifyFileLink({ secret, days, key, searchParams, now = Date.now() }) {
  if (!secretUsable(secret)) return { ok: false, reason: 'not_configured' };

  const exps = searchParams.getAll('exp');
  const sigs = searchParams.getAll('sig');
  if (exps.length === 0 || sigs.length === 0) return { ok: false, reason: 'missing' };
  if (exps.length > 1 || sigs.length > 1 || !EXP_RE.test(exps[0]) || !SIG_RE.test(sigs[0])) {
    return { ok: false, reason: 'malformed' };
  }
  const [exp] = exps;
  const [sig] = sigs;

  const expected = await fileLinkSignature(secret, key, exp);
  if (!(await safeEqual(sig, expected))) return { ok: false, reason: 'bad_signature' };

  const nowSeconds = Math.floor(now / 1000);
  const expSeconds = Number(exp);
  if (expSeconds <= nowSeconds) return { ok: false, reason: 'expired' };
  if (expSeconds > nowSeconds + (linkDays(days) + 1) * DAY) return { ok: false, reason: 'too_far' };

  return { ok: true };
}
