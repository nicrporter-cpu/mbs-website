import { corsHeaders, handlePreflight, jsonResponse } from './lib/cors.js';
import { looksLikeSpam } from './lib/spam.js';
import { validate } from './lib/validate.js';
import { storeJoinFiles, deleteStoredFiles, getStoredFile, FILE_KEY_RE } from './lib/files.js';
import { readFormData, BodyTooLarge } from './lib/body.js';
import { ipAllowed, recipientAllowed, recipientHash } from './lib/ratelimit.js';
import { reserveEmail } from './lib/budget.js';
import { verifyFileLink } from './lib/filelink.js';
import { handleDecision } from './decision.js';
import { handleScheduled } from './retention.js';
import { findEvent, registrationProblem } from './lib/events.js';
import { appendRow } from './lib/sheets.js';
import { sendEmail } from './lib/email.js';
import { joinNotification, eventNotification, contactNotification } from './templates/notify.js';
import { confirmationFor } from './templates/confirm.js';
import { LOG_EVENTS, logEvent, errorFields } from './lib/log.js';
import { munichTime } from './lib/time.js';
import { NEWSLETTER_CONSENT_VERSION } from './lib/newsletter.js';
import { handleNewsletterSignup, handleNewsletterConfirm, handleNewsletterUnsubscribe } from './newsletter.js';

// The Durable Object class behind the EMAIL_BUDGET binding (wrangler.toml).
export { EmailBudget } from './lib/budget.js';

const EMAIL_FIELD = { join: 'email', event: 'email', contact: 'email', newsletter: 'news_email' };

function rateLimited(request, env) {
  const response = jsonResponse({ ok: false, error: 'rate_limited' }, 429, request, env);
  response.headers.set('Retry-After', '60');
  return response;
}

async function handleSubmit(request, env) {
  // Checked before the body is read, so a flood of requests costs little.
  if (!(await ipAllowed(env, request))) return rateLimited(request, env);

  let formData;
  try {
    formData = await readFormData(request);
  } catch (e) {
    if (e instanceof BodyTooLarge) return jsonResponse({ ok: false, error: 'too_large' }, 413, request, env);
    return jsonResponse({ ok: false, error: 'bad_request' }, 400, request, env);
  }

  const formType = String(formData.get('formType') || '');
  if (!['join', 'event', 'contact', 'newsletter'].includes(formType)) {
    return jsonResponse({ ok: false, error: 'unknown_form_type' }, 400, request, env);
  }

  // Spam: pretend success, do nothing. See lib/spam.js.
  if (looksLikeSpam(formData)) {
    return jsonResponse({ ok: true }, 200, request, env);
  }

  const { valid, errors, fileTypes } = await validate(formType, formData);
  if (!valid) {
    return jsonResponse({ ok: false, errors }, 400, request, env);
  }

  const event = formType === 'event' ? findEvent(formData.get('event_id')) : null;
  if (formType === 'event') {
    const problem = registrationProblem(event, String(formData.get('membership')).trim());
    if (problem) return jsonResponse({ ok: false, error: problem }, 409, request, env);
  }

  // The signup must name the consent text the visitor saw (see lib/newsletter.js).
  if (formType === 'newsletter' && formData.get('news_consent_version') !== NEWSLETTER_CONSENT_VERSION) {
    return jsonResponse({ ok: false, error: 'consent_version' }, 409, request, env);
  }

  // Every form sends an auto-reply to the address typed in. This limit stops
  // the forms from being used to fill a stranger's inbox.
  if (!(await recipientAllowed(env, formData.get(EMAIL_FIELD[formType])))) return rateLimited(request, env);

  const lang = String(formData.get('mbs_lang') || 'en') === 'de' ? 'de' : 'en';

  // Double opt-in: only the confirmation email, no Sheet row, no board email.
  if (formType === 'newsletter') return handleNewsletterSignup(request, env, formData, lang);

  const submissionId = crypto.randomUUID();
  const submittedAt = munichTime();

  let files = { cv: null, enrollment: null };
  if (formType === 'join') {
    try {
      const baseUrl = new URL(request.url).origin;
      files = await storeJoinFiles(env, formData, submissionId, fileTypes, baseUrl);
    } catch (e) {
      logEvent(LOG_EVENTS.STORAGE_FAILED, { form: formType, ...errorFields(e) });
      // Both files are required, so an application without them is not
      // complete. The visitor sees the "email us directly" message instead.
      return jsonResponse({ ok: false, error: 'delivery_failed' }, 502, request, env);
    }
  }

  let sheetOk = false;
  try {
    const spreadsheetId = formType === 'event' ? env.EVENTS_SPREADSHEET_ID : env.SPREADSHEET_ID;
    if (spreadsheetId) {
      const row = buildSheetRow(formType, formData, submittedAt, files, event, lang, submissionId);
      await appendRow(env, spreadsheetId, sheetTabFor(formType), row);
      sheetOk = true;
    } else {
      logEvent(LOG_EVENTS.SHEET_APPEND_FAILED, { form: formType, code: 'not_configured' });
    }
  } catch (e) {
    logEvent(LOG_EVENTS.SHEET_APPEND_FAILED, { form: formType, ...errorFields(e) });
  }

  // The event notification email only links to the Sheet, so without the row
  // the registration would be lost. Report the failure and send no emails.
  if (formType === 'event' && !sheetOk) {
    return jsonResponse({ ok: false, error: 'delivery_failed' }, 502, request, env);
  }

  // Validated above; trimmed, so it is exactly the address that was checked.
  const submitterEmail = String(formData.get(EMAIL_FIELD[formType]) || '').trim();

  // The notification needs a slot of the day's emails (lib/budget.js). When
  // they are used up, it is skipped: the row is in the Sheet, and the log
  // shows email_budget_exhausted.
  let notifyOk = false;
  if (await reserveEmail(env, { pool: 'shared', log: { form: formType, mail: 'notification' } })) {
    try {
      const html = buildNotificationHtml(formType, formData, files, env, event);
      await sendEmail(env, {
        to: env.NOTIFY_TO_EMAIL,
        subject: notificationSubject(formType, event),
        html,
        // The event notification leaves out contact details, so no reply-to either.
        replyTo: formType === 'event' ? undefined : submitterEmail || undefined
      });
      notifyOk = true;
    } catch (e) {
      logEvent(LOG_EVENTS.NOTIFY_EMAIL_FAILED, { form: formType, ...errorFields(e) });
    }
  }

  // Auto-reply is a nice-to-have; its failure never changes the response. It
  // needs a slot of the day's emails and one of this mailbox's emails; if
  // either is used up, it is skipped and the visitor still sees success.
  try {
    const confirmation = confirmationFor(formType, lang, event);
    if (confirmation && submitterEmail && await reserveEmail(env, {
      pool: 'shared', recipient: await recipientHash(submitterEmail), log: { form: formType, mail: 'auto_reply' }
    })) {
      await sendEmail(env, {
        to: submitterEmail,
        subject: confirmation.subject,
        html: confirmation.html,
        template: confirmation.template,
        // Event replies (questions, cancellations) should reach the board, not no-reply@.
        replyTo: formType === 'event' ? env.NOTIFY_TO_EMAIL : undefined
      });
    }
  } catch (e) {
    logEvent(LOG_EVENTS.AUTO_REPLY_FAILED, { form: formType, ...errorFields(e) });
  }

  if (!sheetOk && !notifyOk) {
    // Genuinely nothing succeeded — tell the frontend so it can show the
    // "please email us directly" fallback instead of a false success. Nobody
    // knows about the stored files, so they are deleted again.
    await deleteStoredFiles(env, [files.cv, files.enrollment].filter(Boolean).map(f => f.key));
    return jsonResponse({ ok: false, error: 'delivery_failed' }, 502, request, env);
  }

  return jsonResponse({ ok: true }, 200, request, env);
}

function sheetTabFor(formType) {
  return { join: 'Join', event: 'Events', contact: 'Contact' }[formType];
}

function notificationSubject(formType, event) {
  return {
    join: 'New membership application',
    event: event && `New event registration: ${event.de.title}`,
    contact: 'New contact form message'
  }[formType];
}

function buildNotificationHtml(formType, formData, files, env, event) {
  if (formType === 'join') return joinNotification(formData, files);
  if (formType === 'event') return eventNotification(formData, event, env.EVENTS_SPREADSHEET_ID);
  return contactNotification(formData);
}

function buildSheetRow(formType, formData, submittedAt, files, event, lang, submissionId) {
  if (formType === 'join') {
    return [
      submittedAt,
      formData.get('firstname') || '',
      formData.get('lastname') || '',
      formData.get('email') || '',
      formData.get('university') || '',
      formData.get('level') || '',
      formData.get('studyprogram') || '',
      formData.get('language') || '',
      formData.get('motivation') || '',
      formData.get('interests') || '',
      files.cv ? files.cv.url : '',
      files.enrollment ? files.enrollment.url : ''
    ];
  }
  if (formType === 'event') {
    return [
      submittedAt,
      'offen', // Status: the board changes this to "zugesagt" / "abgesagt"
      event.id,
      event.de.title, // always German, so the Sheet can be filtered by event
      event.iso,
      formData.get('membership') || '',
      formData.get('firstname') || '',
      formData.get('lastname') || '',
      formData.get('email') || '',
      formData.get('phone') || '',
      formData.get('university') || '',
      formData.get('level') || '',
      formData.get('studyprogram') || '',
      formData.get('semester') || '',
      lang, // language for the confirmed/declined email
      submissionId // the next column, "Mail", is filled in by apps-script/Code.gs
    ];
  }
  // contact
  return [
    submittedAt,
    formData.get('firstname') || '',
    formData.get('lastname') || '',
    formData.get('email') || '',
    formData.get('role') || '',
    formData.get('message') || ''
  ];
}

// Only the types the Join form accepts are served with their own type.
const SERVABLE_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];

// Content-Disposition with an ASCII fallback name and the full name in UTF-8
// (RFC 6266 / RFC 5987), so names such as "Lebenslauf_Müller.pdf" work.
export function contentDisposition(name) {
  const full = String(name || 'file').normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, '');
  const ascii = full.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '');
  const encoded = encodeURIComponent(full).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  return `attachment; filename="${ascii || 'file'}"; filename*=UTF-8''${encoded}`;
}

async function handleGetFile(request, env, rawKey) {
  // Files are opened by the board straight from an email or the Sheet, never
  // by a script on another site, so these responses carry no CORS headers.
  const plain = (text, status) => new Response(text, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
  });

  const url = new URL(request.url);
  // Every failed check gets the same answer, so a probe learns nothing about
  // which part was wrong or whether the file exists. The log line holds only
  // the reason code: no key, no signature.
  const forbidden = reason => {
    logEvent(LOG_EVENTS.FILE_AUTH_REJECTED, { code: reason });
    return plain('Forbidden', 403);
  };

  let key;
  try {
    key = decodeURIComponent(rawKey);
  } catch (e) {
    return plain('Bad request', 400);
  }

  const check = await verifyFileLink({
    secret: env.FILE_LINK_SECRET,
    days: env.FILE_LINK_DAYS,
    key,
    searchParams: url.searchParams
  });
  if (!check.ok) return forbidden(check.reason);

  if (!FILE_KEY_RE.test(key)) return plain('Not found', 404);

  const object = await getStoredFile(env, key);
  if (!object) return plain('Not found', 404);

  const stored = object.httpMetadata?.contentType;
  const headers = new Headers({
    'Content-Type': SERVABLE_TYPES.includes(stored) ? stored : 'application/octet-stream',
    'Content-Disposition': contentDisposition(object.customMetadata?.originalName),
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Referrer-Policy': 'no-referrer'
  });
  return new Response(object.body, { status: 200, headers });
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return handlePreflight(request, env);

    const url = new URL(request.url);

    if (request.method === 'POST' && url.pathname === '/submit') {
      try {
        return await handleSubmit(request, env);
      } catch (e) {
        logEvent(LOG_EVENTS.UNHANDLED_ERROR, { route: '/submit', name: errorFields(e).name });
        return jsonResponse({ ok: false, error: 'server_error' }, 500, request, env);
      }
    }

    if (request.method === 'POST' && url.pathname === '/event-decision') {
      try {
        return await handleDecision(request, env);
      } catch (e) {
        logEvent(LOG_EVENTS.UNHANDLED_ERROR, { route: '/event-decision', name: errorFields(e).name });
        return jsonResponse({ ok: false, error: 'server_error' }, 500, request, env);
      }
    }

    const newsletterRoutes = { '/newsletter/confirm': handleNewsletterConfirm, '/newsletter/unsubscribe': handleNewsletterUnsubscribe };
    if (request.method === 'POST' && Object.hasOwn(newsletterRoutes, url.pathname)) {
      try {
        return await newsletterRoutes[url.pathname](request, env);
      } catch (e) {
        logEvent(LOG_EVENTS.UNHANDLED_ERROR, { route: url.pathname, name: errorFields(e).name });
        return jsonResponse({ ok: false, error: 'server_error' }, 500, request, env);
      }
    }

    if (request.method === 'GET' && url.pathname.startsWith('/files/')) {
      try {
        return await handleGetFile(request, env, url.pathname.slice('/files/'.length));
      } catch (e) {
        logEvent(LOG_EVENTS.UNHANDLED_ERROR, { route: '/files', name: errorFields(e).name });
        return new Response('Server error', { status: 500 });
      }
    }

    return new Response('Not found', { status: 404, headers: corsHeaders(request, env) });
  },

  // Cron trigger (wrangler.toml [triggers]): deletes data after the periods in
  // the privacy notice. Off unless RETENTION_ENABLED = "true". See retention.js.
  scheduled(controller, env, ctx) {
    handleScheduled(controller, env, ctx);
  }
};
