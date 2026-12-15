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
  // GET /files/ was refused because the token was missing or wrong.
  FILE_AUTH_REJECTED: 'file_auth_rejected',
  // POST /event-decision was refused because the credential was missing or wrong.
  DECISION_AUTH_REJECTED: 'decision_auth_rejected',
  // An error nobody expected; the visitor got server_error.
  UNHANDLED_ERROR: 'unhandled_error'
});

const KNOWN_EVENTS = new Set(Object.values(LOG_EVENTS));

// Events that mean something is broken, logged with console.error. The rest
// (refused requests) are expected now and then and go to console.warn.
const ERROR_EVENTS = new Set([
  LOG_EVENTS.STORAGE_FAILED, LOG_EVENTS.STORAGE_CLEANUP_FAILED, LOG_EVENTS.SHEET_APPEND_FAILED,
  LOG_EVENTS.NOTIFY_EMAIL_FAILED, LOG_EVENTS.AUTO_REPLY_FAILED, LOG_EVENTS.DECISION_EMAIL_FAILED,
  LOG_EVENTS.RATE_LIMITER_MISSING, LOG_EVENTS.RATE_LIMITER_FAILED, LOG_EVENTS.UNHANDLED_ERROR
]);

const FIELD_CHECKS = {
  // HTTP status code from a provider.
  status: v => Number.isInteger(v) && v >= 100 && v <= 599,
  // A short code such as 'sheets_append_failed' or 'mismatch'. Lower case,
  // digits and underscores only, so no address, token or sentence fits.
  code: v => typeof v === 'string' && /^[a-z0-9_]{1,40}$/.test(v),
  // An error class name such as 'TypeError'. Never the message.
  name: v => typeof v === 'string' && /^[A-Za-z]{1,40}$/.test(v),
  limiter: v => v === 'SUBMIT_IP_LIMITER' || v === 'SUBMIT_EMAIL_LIMITER',
  form: v => ['join', 'event', 'contact', 'newsletter'].includes(v),
  route: v => ['/submit', '/event-decision', '/files'].includes(v)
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
