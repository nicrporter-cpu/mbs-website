// Daily email budget. Resend's free plan sends at most 100 emails a day, and
// the per-minute limits in ratelimit.js cannot count per day, so one person
// could use up a whole day's emails in a few minutes. Then the confirmed and
// declined emails from POST /event-decision would fail.
//
// One Durable Object (EmailBudget, instance "daily") counts the emails of the
// current UTC day in its SQLite storage:
//
//   total        every email the Worker reserved today
//   to:<hash>    auto-replies and newsletter confirmations to one mailbox.
//                <hash> is the SHA-256 of ratelimit.js mailboxKey(): lower
//                case, "+tag" removed. The address itself is never stored.
//
// Before each email the Worker asks for one slot (reserveEmail below):
//
//   pool "shared"    forms and newsletter. May use EMAIL_DAILY_LIMIT minus
//                    EMAIL_DECISION_RESERVE, so the reserve stays free for
//                    the board's confirmed/declined emails.
//   pool "decision"  POST /event-decision. May use all of EMAIL_DAILY_LIMIT.
//   recipient        if given, also at most EMAIL_PER_RECIPIENT_DAILY emails a
//                    day to that mailbox.
//
// A slot is used when it is reserved, even if Resend then fails, so the count
// never falls below what Resend may have counted. Rows of earlier days are
// deleted on the next reservation. See worker/README.md "Daily email budget".

import { DurableObject } from 'cloudflare:workers';
import { LOG_EVENTS, logEvent, errorFields } from './log.js';

// Used when a value in wrangler.toml [vars] is missing or not a whole number
// in range. The same numbers are in wrangler.toml.
export const BUDGET_DEFAULTS = Object.freeze({ daily: 100, reserve: 10, perRecipient: 2 });

const HASH_RE = /^[0-9a-f]{64}$/;
const POOLS = ['shared', 'decision'];

function wholeNumber(value, min, max, fallback) {
  const text = String(value ?? '').trim();
  if (!/^\d{1,6}$/.test(text)) return fallback;
  const n = Number(text);
  return n >= min && n <= max ? n : fallback;
}

// The limits from [vars]. The reserve can't be larger than the daily limit.
export function budgetLimits(env = {}) {
  const daily = wholeNumber(env.EMAIL_DAILY_LIMIT, 1, 100000, BUDGET_DEFAULTS.daily);
  const reserve = Math.min(wholeNumber(env.EMAIL_DECISION_RESERVE, 0, 100000, BUDGET_DEFAULTS.reserve), daily);
  const perRecipient = wholeNumber(env.EMAIL_PER_RECIPIENT_DAILY, 1, 1000, BUDGET_DEFAULTS.perRecipient);
  return { daily, reserve, perRecipient };
}

// "2026-12-16" for the UTC day of a time in milliseconds.
export function utcDay(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

// Checks a request to reserve() and throws on anything else, so a mistake in
// the Worker can't store something that isn't a hash.
export function checkRequest(request) {
  const { pool, recipient } = request || {};
  if (!POOLS.includes(pool)) throw new TypeError('Unknown budget pool');
  if (recipient !== undefined && !HASH_RE.test(recipient)) throw new TypeError('Recipient must be a SHA-256 hex hash');
  return { pool, recipient };
}

// The rule itself, shared by the Durable Object and the test fake.
// total: emails reserved today; sentTo: emails to this mailbox today (null if
// the email has no per-recipient limit). The daily limit is checked first.
export function decide(limits, pool, total, sentTo) {
  const cap = pool === 'decision' ? limits.daily : limits.daily - limits.reserve;
  if (total >= cap) return { ok: false, reason: 'daily' };
  if (sentTo !== null && sentTo >= limits.perRecipient) return { ok: false, reason: 'recipient' };
  return { ok: true };
}

export class EmailBudget extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); // sets this.ctx and this.env
    this.sql = ctx.storage.sql;
    // The clock, replaceable in tests.
    this.now = () => Date.now();
    this.sql.exec(`CREATE TABLE IF NOT EXISTS sent (
      day TEXT NOT NULL,
      key TEXT NOT NULL,
      count INTEGER NOT NULL,
      PRIMARY KEY (day, key)
    )`);
  }

  #count(day, key) {
    const row = this.sql.exec('SELECT count FROM sent WHERE day = ? AND key = ?', day, key).toArray()[0];
    return row ? Number(row.count) : 0;
  }

  #add(day, key) {
    this.sql.exec(`INSERT INTO sent (day, key, count) VALUES (?, ?, 1)
      ON CONFLICT (day, key) DO UPDATE SET count = count + 1`, day, key);
  }

  // Reserves one email for today, or says why not: { ok: true } or
  // { ok: false, reason: 'daily' | 'recipient' }. Synchronous and in one
  // transaction, so two requests can never take the same last slot.
  reserve(request) {
    const { pool, recipient } = checkRequest(request);
    const limits = budgetLimits(this.env);
    const day = utcDay(this.now());
    return this.ctx.storage.transactionSync(() => {
      this.sql.exec('DELETE FROM sent WHERE day < ?', day);
      const recipientKey = recipient ? `to:${recipient}` : null;
      const verdict = decide(limits, pool, this.#count(day, 'total'), recipientKey ? this.#count(day, recipientKey) : null);
      if (verdict.ok) {
        this.#add(day, 'total');
        if (recipientKey) this.#add(day, recipientKey);
      }
      return verdict;
    });
  }

  // Deletes the counts of earlier days. Returns how many rows were deleted.
  prune() {
    const day = utcDay(this.now());
    return this.sql.exec('DELETE FROM sent WHERE day < ?', day).rowsWritten;
  }
}

// Deletes the counts of earlier days. Run by the daily cron (retention.js
// handleScheduled), whether or not retention is switched on, so the mailbox
// hashes are gone by the following day even if no email is sent that day.
export async function pruneEmailBudget(env) {
  const ns = env.EMAIL_BUDGET;
  if (!ns || typeof ns.idFromName !== 'function' || typeof ns.get !== 'function') return;
  try {
    await ns.get(ns.idFromName('daily')).prune();
  } catch (e) {
    logEvent(LOG_EVENTS.EMAIL_BUDGET_FAILED, { code: 'error', name: errorFields(e).name, route: 'cron' });
  }
}

// Seconds until the next UTC midnight, for a Retry-After header.
export function secondsUntilNextUtcDay(ms = Date.now()) {
  const next = new Date(ms);
  next.setUTCHours(24, 0, 0, 0);
  return Math.max(1, Math.ceil((next.getTime() - ms) / 1000));
}

// Asks the budget for one email. Returns true if the email may be sent.
//   pool       'shared' or 'decision'
//   recipient  SHA-256 hex of the mailbox (see ratelimit.js recipientHash), or
//              undefined for emails to the board and decision emails
//   log        fields for the log line: { form, route, mail }
//
// If the binding is missing or the Durable Object fails, the email is sent
// anyway and an error is logged. The budget protects a free quota; refusing
// every email because of a Cloudflare problem would lose real applications
// and decisions, and Resend still enforces its own limit.
export async function reserveEmail(env, { pool, recipient, log = {} }) {
  const ns = env.EMAIL_BUDGET;
  if (!ns || typeof ns.idFromName !== 'function' || typeof ns.get !== 'function') {
    logEvent(LOG_EVENTS.EMAIL_BUDGET_FAILED, { ...log, code: 'missing' });
    return true;
  }
  let verdict;
  try {
    verdict = await ns.get(ns.idFromName('daily')).reserve({ pool, recipient });
  } catch (e) {
    logEvent(LOG_EVENTS.EMAIL_BUDGET_FAILED, { ...log, code: 'error', name: errorFields(e).name });
    return true;
  }
  if (!verdict || typeof verdict.ok !== 'boolean') {
    logEvent(LOG_EVENTS.EMAIL_BUDGET_FAILED, { ...log, code: 'bad_answer' });
    return true;
  }
  if (!verdict.ok) {
    logEvent(LOG_EVENTS.EMAIL_BUDGET_EXHAUSTED, { ...log, code: verdict.reason === 'recipient' ? 'recipient' : 'daily' });
  }
  return verdict.ok;
}
