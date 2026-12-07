import { corsHeaders, handlePreflight, jsonResponse } from './lib/cors.js';
import { looksLikeSpam } from './lib/spam.js';
import { validate } from './lib/validate.js';
import { storeJoinFiles, getStoredFile } from './lib/files.js';
import { handleDecision } from './decision.js';
import { findEvent, registrationProblem } from './lib/events.js';
import { appendRow } from './lib/sheets.js';
import { sendEmail } from './lib/email.js';
import { joinNotification, eventNotification, contactNotification, newsletterNotification } from './templates/notify.js';
import { confirmationFor } from './templates/confirm.js';

const EMAIL_FIELD = { join: 'email', event: 'email', contact: 'email', newsletter: 'news_email' };

// Munich local time (CET/CEST), not UTC — readable at a glance in the Sheet
// and auto-recognized by Google Sheets as a date/time value.
function nowMunichTime() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false
  }).formatToParts(new Date());
  const get = type => parts.find(p => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}:${get('second')}`;
}

async function handleSubmit(request, env) {
  let formData;
  try {
    formData = await request.formData();
  } catch (e) {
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

  const { valid, errors } = validate(formType, formData);
  if (!valid) {
    return jsonResponse({ ok: false, errors }, 400, request, env);
  }

  const event = formType === 'event' ? findEvent(formData.get('event_id')) : null;
  if (formType === 'event') {
    const problem = registrationProblem(event, String(formData.get('membership')).trim());
    if (problem) return jsonResponse({ ok: false, error: problem }, 409, request, env);
  }

  const submissionId = crypto.randomUUID();
  const submittedAt = nowMunichTime();
  const lang = String(formData.get('mbs_lang') || 'en') === 'de' ? 'de' : 'en';

  let files = { cv: null, enrollment: null };
  if (formType === 'join') {
    try {
      const baseUrl = new URL(request.url).origin;
      files = await storeJoinFiles(env, formData, submissionId, env.ADMIN_FILE_TOKEN, baseUrl);
    } catch (e) {
      console.error('File storage failed:', e);
      // Non-fatal: continue without file links rather than losing the whole
      // application over a storage hiccup.
    }
  }

  let sheetOk = false;
  try {
    const spreadsheetId = formType === 'event' ? env.EVENTS_SPREADSHEET_ID : env.SPREADSHEET_ID;
    if (spreadsheetId) {
      const row = buildSheetRow(formType, formData, submittedAt, files, event, lang, submissionId);
      await appendRow(env, spreadsheetId, sheetTabFor(formType), row);
      sheetOk = true;
    }
  } catch (e) {
    console.error('Sheet append failed:', e);
  }

  // The event notification email only links to the Sheet, so without the row
  // the registration would be lost. Report the failure and send no emails.
  if (formType === 'event' && !sheetOk) {
    return jsonResponse({ ok: false, error: 'delivery_failed' }, 502, request, env);
  }

  let notifyOk = false;
  try {
    const html = buildNotificationHtml(formType, formData, files, env, event);
    await sendEmail(env, {
      to: env.NOTIFY_TO_EMAIL,
      subject: notificationSubject(formType, event),
      html,
      // The event notification leaves out contact details, so no reply-to either.
      replyTo: formType === 'event' ? undefined : String(formData.get(EMAIL_FIELD[formType]) || '') || undefined
    });
    notifyOk = true;
  } catch (e) {
    console.error('Notification email failed:', e);
  }

  // Auto-reply is a nice-to-have; its failure never changes the response.
  try {
    const confirmation = confirmationFor(formType, lang, event);
    const submitterEmail = String(formData.get(EMAIL_FIELD[formType]) || '').trim();
    if (confirmation && submitterEmail) {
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
    console.error('Auto-reply failed:', e);
  }

  if (!sheetOk && !notifyOk) {
    // Genuinely nothing succeeded — tell the frontend so it can show the
    // "please email us directly" fallback instead of a false success.
    return jsonResponse({ ok: false, error: 'delivery_failed' }, 502, request, env);
  }

  return jsonResponse({ ok: true }, 200, request, env);
}

function sheetTabFor(formType) {
  return { join: 'Join', event: 'Events', contact: 'Contact', newsletter: 'Newsletter' }[formType];
}

function notificationSubject(formType, event) {
  return {
    join: 'New membership application',
    event: event && `New event registration: ${event.de.title}`,
    contact: 'New contact form message',
    newsletter: 'New newsletter signup'
  }[formType];
}

function buildNotificationHtml(formType, formData, files, env, event) {
  if (formType === 'join') return joinNotification(formData, files);
  if (formType === 'event') return eventNotification(formData, event, env.EVENTS_SPREADSHEET_ID);
  if (formType === 'contact') return contactNotification(formData);
  return newsletterNotification(formData);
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
  if (formType === 'contact') {
    return [
      submittedAt,
      formData.get('firstname') || '',
      formData.get('lastname') || '',
      formData.get('email') || '',
      formData.get('role') || '',
      formData.get('message') || ''
    ];
  }
  // newsletter
  return [submittedAt, formData.get('news_email') || ''];
}

async function handleGetFile(request, env, key) {
  const url = new URL(request.url);
  const token = url.searchParams.get('token') || '';
  if (!env.ADMIN_FILE_TOKEN || token !== env.ADMIN_FILE_TOKEN) {
    return new Response('Forbidden', { status: 403, headers: corsHeaders(request, env) });
  }

  const object = await getStoredFile(env, key);
  if (!object) {
    return new Response('Not found', { status: 404, headers: corsHeaders(request, env) });
  }

  const headers = new Headers(corsHeaders(request, env));
  headers.set('Content-Type', object.httpMetadata?.contentType || 'application/octet-stream');
  const originalName = object.customMetadata?.originalName;
  headers.set('Content-Disposition', `attachment${originalName ? `; filename="${originalName.replace(/"/g, '')}"` : ''}`);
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
        console.error('Unhandled /submit error:', e);
        return jsonResponse({ ok: false, error: 'server_error' }, 500, request, env);
      }
    }

    if (request.method === 'POST' && url.pathname === '/event-decision') {
      try {
        return await handleDecision(request, env);
      } catch (e) {
        console.error('Unhandled /event-decision error:', e);
        return jsonResponse({ ok: false, error: 'server_error' }, 500, request, env);
      }
    }

    if (request.method === 'GET' && url.pathname.startsWith('/files/')) {
      const key = decodeURIComponent(url.pathname.slice('/files/'.length));
      return handleGetFile(request, env, key);
    }

    return new Response('Not found', { status: 404, headers: corsHeaders(request, env) });
  }
};
