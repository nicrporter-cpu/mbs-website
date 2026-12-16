// POST /event-decision: sends one "place confirmed" or "no place" email. Called
// only by the script in the event Sheet (../apps-script/Code.gs), one request
// per person, with the shared DECISION_SECRET. The Sheet says who gets which
// email; all event details and custom texts come from the event list.

import { calendarAttachment } from './lib/calendar.js';
import { jsonResponse } from './lib/cors.js';
import { sendEmail } from './lib/email.js';
import { findEvent, formatEventDate } from './lib/events.js';
import { EMAIL_RE } from './lib/validate.js';
import { safeEqual } from './lib/secure.js';
import { reserveEmail } from './lib/budget.js';
import { LOG_EVENTS, logEvent, errorFields } from './lib/log.js';

const TEMPLATE = { zugesagt: 'event-confirmed', abgesagt: 'event-declined' };
const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

// Compares hashes, so the time taken says nothing about the secret. Returns
// null when authorized, otherwise a short reason for the log.
async function authProblem(request, env) {
  const secret = env.DECISION_SECRET || '';
  if (secret.length < 32) return 'not_configured'; // not set up (or too weak): stay closed
  const given = request.headers.get('Authorization') || '';
  if (!given) return 'missing';
  return (await safeEqual(given, `Bearer ${secret}`)) ? null : 'mismatch';
}

function decisionEmail(event, status, lang) {
  const { title, confirmNote, declineNote } = event[lang];
  // A single space when there's no custom text: the paragraph collapses, and
  // the value isn't empty, which Resend might treat as a missing variable.
  if (status === 'zugesagt') {
    return {
      subject: lang === 'de' ? `Du bist dabei: ${title}` : `You're in: ${title}`,
      variables: {
        EVENT_TITLE: title,
        EVENT_DATE: formatEventDate(event.iso, lang),
        EVENT_TIME: event.time,
        EVENT_LOCATION: event.location,
        EVENT_NOTE: confirmNote || ' '
      },
      attachments: [calendarAttachment(event, lang)]
    };
  }
  return {
    subject: lang === 'de' ? `Deine Anmeldung zu ${title}` : `Your registration for ${title}`,
    variables: { EVENT_TITLE: title, EVENT_NOTE: declineNote || ' ' }
  };
}

export async function handleDecision(request, env) {
  const reply = (body, status) => jsonResponse(body, status, request, env);
  const problem = await authProblem(request, env);
  if (problem) {
    logEvent(LOG_EVENTS.DECISION_AUTH_REJECTED, { code: problem });
    return reply({ ok: false, error: 'unauthorized' }, 401);
  }

  let body;
  try {
    body = await request.json();
  } catch (e) {
    return reply({ ok: false, error: 'bad_request' }, 400);
  }
  const text = name => (body && typeof body[name] === 'string' ? body[name].trim() : '');
  const id = text('id');
  const status = text('status');
  const lang = text('lang');
  const email = text('email');
  const previous = text('previous'); // the Sheet's "Mail" cell before this send

  if (!UUID_RE.test(id)) return reply({ ok: false, error: 'invalid_id' }, 400);
  if (!Object.hasOwn(TEMPLATE, status)) return reply({ ok: false, error: 'invalid_status' }, 400);
  if (!['de', 'en'].includes(lang)) return reply({ ok: false, error: 'invalid_language' }, 400);
  if (!EMAIL_RE.test(email) || email.length > 200 || /[,;<>]/.test(email)) {
    return reply({ ok: false, error: 'invalid_email' }, 400);
  }
  if (!/^[a-z0-9 :-]{0,60}$/.test(previous)) return reply({ ok: false, error: 'invalid_previous' }, 400);

  const event = findEvent(text('eventId'));
  if (!event) return reply({ ok: false, error: 'event_unknown' }, 409);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Berlin' });
  if (event.iso < today) return reply({ ok: false, error: 'event_past' }, 409);

  // Decisions may use the whole daily email budget, including the reserve the
  // forms can't touch (lib/budget.js). When it is used up, the answer is the
  // same as for Resend's own limit, so the Sheet's script stops and says so.
  if (!(await reserveEmail(env, { pool: 'decision', log: { route: '/event-decision', mail: 'decision' } }))) {
    return reply({ ok: false, error: 'email_limit' }, 429);
  }

  const { subject, variables, attachments } = decisionEmail(event, status, lang);
  try {
    await sendEmail(env, {
      to: email,
      subject,
      template: { id: `${TEMPLATE[status]}-${lang}`, variables },
      attachments,
      replyTo: env.NOTIFY_TO_EMAIL,
      // Repeating the same send (after a timeout, say) within 24 hours doesn't
      // send a second email. A changed decision has a new key and does.
      idempotencyKey: `event-decision/${id}/${status}/${previous.replace(/ /g, '_') || 'first'}`
    });
  } catch (e) {
    logEvent(LOG_EVENTS.DECISION_EMAIL_FAILED, errorFields(e));
    return reply({ ok: false, error: e.status === 429 ? 'email_limit' : 'email_failed' }, e.status === 429 ? 429 : 502);
  }
  return reply({ ok: true }, 200);
}
