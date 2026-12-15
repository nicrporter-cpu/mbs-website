// Request limits for POST /submit, using Cloudflare's rate limiting bindings
// (see the [[ratelimits]] entries in ../../wrangler.toml). Counts are kept per
// Cloudflare location and are approximate, which is fine here: the aim is to
// stop one script from sending hundreds of emails, not to count exactly.
//
//   SUBMIT_IP_LIMITER     key: the visitor's IP address
//   SUBMIT_EMAIL_LIMITER  key: a hash of the address the auto-reply goes to,
//                         so the raw address never reaches the limiter
//
// A missing binding is a configuration mistake: the request is refused, so the
// mistake shows up at once instead of leaving the forms unprotected. If the
// limiter itself fails, the request goes through, so a Cloudflare hiccup
// doesn't lose a real application.

import { sha256Hex } from './secure.js';

async function allowed(limiter, name, key) {
  if (!limiter || typeof limiter.limit !== 'function') {
    console.error(`Rate limiter ${name} is not configured`);
    return false;
  }
  try {
    const { success } = await limiter.limit({ key });
    return success;
  } catch (e) {
    console.error(`Rate limiter ${name} failed`);
    return true;
  }
}

export function clientIp(request) {
  return request.headers.get('CF-Connecting-IP') || 'unknown';
}

export function ipAllowed(env, request) {
  return allowed(env.SUBMIT_IP_LIMITER, 'SUBMIT_IP_LIMITER', `ip:${clientIp(request)}`);
}

export async function recipientAllowed(env, email) {
  const key = `to:${await sha256Hex(String(email).trim().toLowerCase())}`;
  return allowed(env.SUBMIT_EMAIL_LIMITER, 'SUBMIT_EMAIL_LIMITER', key);
}
