// Structured log lines for alerting. Every line is one JSON object with an
// `event` from LOG_EVENTS below, so an alert can match on the name alone.
//
// Lines never hold form content, email addresses, IP addresses, limiter keys,
// tokens or provider response bodies. logEvent() enforces this: it keeps only
// the fields in FIELD_CHECKS, and only values that pass the check, and drops
// everything else.

export const LOG_EVENTS = Object.freeze({
  // A Join upload could not be written to R2. The applicant got delivery_failed.
  STORAGE_FAILED: 'storage_failed',
  // Files stored for a failed submission could not be deleted again.
  STORAGE_CLEANUP_FAILED: 'storage_cleanup_failed',
  // No row was written to the Google Sheet (or no Sheet ID is configured).
  SHEET_APPEND_FAILED: 'sheet_append_failed',
  // The notification email to the board failed.
  NOTIFY_EMAIL_FAILED: 'notify_email_failed',
  // The auto-reply to the person who submitted a form failed.
  AUTO_REPLY_FAILED: 'auto_reply_failed',
  // A confirmed/declined email from POST /event-decision failed.
  DECISION_EMAIL_FAILED: 'decision_email_failed',
  // A request was refused by a rate limiter. `limiter` names which one.
  RATE_LIMITED: 'rate_limited',
  // A rate limiter binding is missing, so every request is refused.
  RATE_LIMITER_MISSING: 'rate_limiter_missing',
  // A rate limiter threw; the request was let through without a limit.
  RATE_LIMITER_FAILED: 'rate_limiter_failed',
  // The daily email budget (src/lib/budget.js) is used up, so one email was
  // not sent. `code` is 'daily' (all of today's emails are used) or
  // 'recipient' (this mailbox got its emails for today); `mail` says which
  // email; `form` or `route` where. Never the address.
  EMAIL_BUDGET_EXHAUSTED: 'email_budget_exhausted',
  // The email budget could not be asked (`code` 'missing', 'error' or
  // 'bad_answer'). The email was sent without counting it.
  EMAIL_BUDGET_FAILED: 'email_budget_failed',
  // GET /files/ was refused because the token was missing or wrong.
  FILE_AUTH_REJECTED: 'file_auth_rejected',
  // POST /event-decision was refused because the credential was missing or wrong.
  DECISION_AUTH_REJECTED: 'decision_auth_rejected',
  // Newsletter (src/newsletter.js). NEWSLETTER_SECRET or SPREADSHEET_ID is
  // missing, so signups and links are refused. `code` says which.
  NEWSLETTER_NOT_CONFIGURED: 'newsletter_not_configured',
  // The double opt-in email could not be sent. The visitor got delivery_failed.
  NEWSLETTER_EMAIL_FAILED: 'newsletter_email_failed',
  // A confirmation or unsubscribe could not be read from or written to the
  // Sheet. The visitor got delivery_failed. `route` says which.
  NEWSLETTER_SAVE_FAILED: 'newsletter_save_failed',
  // An unsubscribe was recorded, but the address's row in the Newsletter tab
  // could not be deleted. A person must delete it by hand.
  NEWSLETTER_ROW_DELETE_FAILED: 'newsletter_row_delete_failed',
  // An error nobody expected; the visitor got server_error.
  UNHANDLED_ERROR: 'unhandled_error',
  // The daily retention job ran (src/retention.js). Counts only.
  RETENTION_RUN: 'retention_run',
  // The retention job ran, but at least one part failed; that part deleted
  // nothing or only some of its due items. Counts and error codes only.
  RETENTION_FAILED: 'retention_failed'
});

const KNOWN_EVENTS = new Set(Object.values(LOG_EVENTS));

// Events that mean something is broken, logged with console.error. The rest
// (refused requests) are expected now and then and go to console.warn.
const ERROR_EVENTS = new Set([
  LOG_EVENTS.STORAGE_FAILED, LOG_EVENTS.STORAGE_CLEANUP_FAILED, LOG_EVENTS.SHEET_APPEND_FAILED,
  LOG_EVENTS.NOTIFY_EMAIL_FAILED, LOG_EVENTS.AUTO_REPLY_FAILED, LOG_EVENTS.DECISION_EMAIL_FAILED,
  LOG_EVENTS.RATE_LIMITER_MISSING, LOG_EVENTS.RATE_LIMITER_FAILED, LOG_EVENTS.UNHANDLED_ERROR,
  LOG_EVENTS.RETENTION_FAILED, LOG_EVENTS.NEWSLETTER_NOT_CONFIGURED, LOG_EVENTS.NEWSLETTER_EMAIL_FAILED,
  LOG_EVENTS.NEWSLETTER_SAVE_FAILED, LOG_EVENTS.NEWSLETTER_ROW_DELETE_FAILED, LOG_EVENTS.EMAIL_BUDGET_FAILED
]);

// Routine events, logged with console.log.
const INFO_EVENTS = new Set([LOG_EVENTS.RETENTION_RUN]);

const isCode = v => typeof v === 'string' && /^[a-z0-9_]{1,40}$/.test(v);
const isCount = v => Number.isInteger(v) && v >= 0;
const isStatus = v => Number.isInteger(v) && v >= 100 && v <= 599;

// One part of a retention summary: either counts, or an error code with an
// optional HTTP status. Any other key or value drops the whole part.
const COUNT_KEYS = ['due', 'deleted', 'kept', 'undated', 'accepted', 'undecided', 'orphans', 'listed'];
function isRetentionPart(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const keys = Object.keys(v);
  if ('error' in v) {
    return isCode(v.error) && keys.every(k => k === 'error' || (k === 'status' && isStatus(v.status)));
  }
  return keys.length > 0 && keys.every(k => COUNT_KEYS.includes(k) && isCount(v[k]));
}

const FIELD_CHECKS = {
  // HTTP status code from a provider.
  status: isStatus,
  // A short code such as 'sheets_append_failed' or 'mismatch'. Lower case,
  // digits and underscores only, so no address, token or sentence fits.
  code: isCode,
  // An error class name such as 'TypeError'. Never the message.
  name: v => typeof v === 'string' && /^[A-Za-z]{1,40}$/.test(v),
  limiter: v => v === 'SUBMIT_IP_LIMITER' || v === 'SUBMIT_EMAIL_LIMITER',
  form: v => ['join', 'event', 'contact', 'newsletter'].includes(v),
  // Which email a budget line is about (src/lib/budget.js).
  mail: v => ['notification', 'auto_reply', 'confirmation', 'decision'].includes(v),
  route: v => ['/submit', '/event-decision', '/files', '/newsletter/confirm', '/newsletter/unsubscribe'].includes(v),
  // Retention job (src/retention.js).
  mode: v => ['disabled', 'dry-run', 'delete'].includes(v),
  events: isRetentionPart,
  contact: isRetentionPart,
  join: isRetentionPart,
  joinFiles: isRetentionPart,
  blockList: isRetentionPart
};

// Builds the line logEvent() writes. Exported for the tests.
export function logLine(event, fields = {}) {
  if (!KNOWN_EVENTS.has(event)) throw new Error('Unknown log event');
  const line = { event };
  for (const [field, check] of Object.entries(FIELD_CHECKS)) {
    if (check(fields[field])) line[field] = fields[field];
  }
  return JSON.stringify(line);
}

export function logEvent(event, fields = {}) {
  const line = logLine(event, fields);
  if (ERROR_EVENTS.has(event)) console.error(line);
  else if (INFO_EVENTS.has(event)) console.log(line);
  else console.warn(line);
}

// The fields of a caught error that are safe to log: its class name, and for
// a ProviderError its status and code.
export function errorFields(e) {
  return { name: e && e.name, status: e && e.status, code: e && e.code };
}

// Thrown when Google or Resend answers with an error. Carries the HTTP status
// and a short code, never the response body: provider messages can quote the
// submitted data, addresses or tokens.
export class ProviderError extends Error {
  constructor(code, status) {
    super(status ? `${code} (${status})` : code);
    this.name = 'ProviderError';
    this.code = code;
    if (status) this.status = status;
  }
}

// Discards a response body that will not be read, so the connection is freed.
export async function discardBody(res) {
  try {
    await res.body?.cancel();
  } catch (e) {
    // Nothing to do: the body is not needed.
  }
}
