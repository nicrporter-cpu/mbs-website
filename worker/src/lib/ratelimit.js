// Request limits for POST /submit, /newsletter/confirm and
// /newsletter/unsubscribe, using Cloudflare's rate limiting bindings
// (see the [[ratelimits]] entries in ../../wrangler.toml). Counts are kept per
// Cloudflare location and are approximate, which is fine here: the aim is to
// stop one script from sending hundreds of emails, not to count exactly.
//
//   SUBMIT_IP_LIMITER     key: the visitor's IP address (all three routes
//                         share it, so signing up and confirming count together)
//   SUBMIT_EMAIL_LIMITER  key: a hash of the address the auto-reply goes to,
//                         so the raw address never reaches the limiter
//
// A missing binding is a configuration mistake: the request is refused, so the
// mistake shows up at once instead of leaving the forms unprotected. If the
// limiter itself fails, the request goes through, so a Cloudflare hiccup
// doesn't lose a real application.
//
// Each outcome is logged with the limiter's name only, never its key.

import { sha256Hex } from './secure.js';
import { LOG_EVENTS, logEvent, errorFields } from './log.js';

async function allowed(limiter, name, key) {
  if (!limiter || typeof limiter.limit !== 'function') {
    logEvent(LOG_EVENTS.RATE_LIMITER_MISSING, { limiter: name });
    return false;
  }
  let success;
  try {
    ({ success } = await limiter.limit({ key }));
  } catch (e) {
    logEvent(LOG_EVENTS.RATE_LIMITER_FAILED, { limiter: name, name: errorFields(e).name });
    return true;
  }
  if (!success) logEvent(LOG_EVENTS.RATE_LIMITED, { limiter: name });
  return success;
}

export function clientIp(request) {
  return request.headers.get('CF-Connecting-IP') || 'unknown';
}

export function ipAllowed(env, request) {
  return allowed(env.SUBMIT_IP_LIMITER, 'SUBMIT_IP_LIMITER', `ip:${clientIp(request)}`);
}

// The mailbox an address delivers to, for counting only: lower case and
// without a "+tag" before the @, so erika+1@ and erika+2@ count as erika@.
export function mailboxKey(email) {
  const address = String(email).trim().toLowerCase();
  const at = address.lastIndexOf('@');
  if (at < 1) return address;
  return address.slice(0, at).replace(/\+.*$/, '') + address.slice(at);
}

// SHA-256 hex of the mailbox. Used as the per-address key here and in the
// daily email budget (budget.js), so neither ever holds the address itself.
export function recipientHash(email) {
  return sha256Hex(mailboxKey(email));
}

export async function recipientAllowed(env, email) {
  const key = `to:${await recipientHash(email)}`;
  return allowed(env.SUBMIT_EMAIL_LIMITER, 'SUBMIT_EMAIL_LIMITER', key);
}
