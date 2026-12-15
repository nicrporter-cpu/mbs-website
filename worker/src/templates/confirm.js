import { formatEventDate } from '../lib/events.js';

// Short auto-reply sent to whoever submitted a form, in whichever site
// language they were using (lang: 'en' | 'de', sent by
// window.MBS_SUBMIT_FORM). Tone matches the existing on-site success copy
// in screens/data.js (successTitle/sentTitle/nl.done) — keep it that short
// and direct if you edit this later.

function wrap(bodyHtml) {
  return `<div style="font-family:sans-serif;font-size:14px;color:#273F63;line-height:1.6">
    <p style="font-weight:700;font-size:16px;margin:0 0 4px">Munich Business Society</p>
    ${bodyHtml}
    <p style="margin-top:24px;color:#6b7280;font-size:12px">munichbusinesssociety@gmail.com</p>
  </div>`;
}

const COPY = {
  join: {
    en: { subject: "We've received your application", body: "<p>Thanks for applying. Your application is in.</p><p>We review every application and get back to you within a few days. If you're shortlisted, we'll invite you to a short interview before the final decision.</p><p>Want to come to an event in the meantime? Just register for it on our website.</p>" },
    de: { subject: 'Deine Bewerbung ist eingegangen', body: '<p>Danke für deine Bewerbung. Sie ist bei uns eingegangen.</p><p>Wir prüfen jede Bewerbung und melden uns innerhalb weniger Tage. Kommst du in die engere Auswahl, laden wir dich vor der finalen Entscheidung zu einem kurzen Interview ein.</p><p>Du willst in der Zwischenzeit zu einem Event kommen? Melde dich einfach auf unserer Website dafür an.</p>' }
  },
  contact: {
    en: { subject: 'Message received', body: "<p>Thanks for writing in — we've got your message and will get back to you soon.</p>" },
    de: { subject: 'Nachricht erhalten', body: '<p>Danke für deine Nachricht — wir melden uns bald bei dir.</p>' }
  },
};

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Double opt-in email for the newsletter (see ../newsletter.js). It goes to
// whatever address was typed in, possibly by someone else, so it holds no
// advertising and no text from the form, only the link. Opening the link
// confirms nothing: the page asks for a click on "Confirm".
const NEWSLETTER_CONFIRM = {
  en: {
    subject: 'Please confirm your newsletter signup',
    body: url => `<p>Someone, hopefully you, entered this email address on munich-business-society.com to receive the Munich Business Society newsletter.</p>
    <p>To confirm, open this link and click “Confirm signup” on the page:</p>
    <p><a href="${url}" style="color:#273F63;font-weight:700">Confirm my newsletter signup</a></p>
    <p>The link works for 48 hours.</p>
    <p>If you didn’t sign up, ignore this email. Without the confirmation, your address is not added to the list.</p>`
  },
  de: {
    subject: 'Bitte bestätige deine Newsletter-Anmeldung',
    body: url => `<p>Jemand, hoffentlich du, hat diese E-Mail-Adresse auf munich-business-society.com für den Newsletter der Munich Business Society eingetragen.</p>
    <p>Zum Bestätigen öffne diesen Link und klicke auf der Seite auf „Anmeldung bestätigen“:</p>
    <p><a href="${url}" style="color:#273F63;font-weight:700">Newsletter-Anmeldung bestätigen</a></p>
    <p>Der Link ist 48 Stunden gültig.</p>
    <p>Wenn du dich nicht angemeldet hast, ignoriere diese E-Mail. Ohne Bestätigung wird deine Adresse nicht in die Liste aufgenommen.</p>`
  }
};

export function newsletterConfirmEmail(lang, url) {
  const copy = NEWSLETTER_CONFIRM[lang] || NEWSLETTER_CONFIRM.en;
  return { subject: copy.subject, html: wrap(copy.body(esc(url))) };
}

// Event auto-reply: the Resend templates event-received-de / event-received-en
// (copies in ../../resend-templates). Both must be published in Resend, or no
// auto-reply goes out. It is sent to whatever address was typed in, so every
// value comes from the event list and none from the form. The subject is set
// here, so it doesn't depend on placeholders working in Resend subjects.
function eventConfirmation(lang, event) {
  const title = event[lang].title;
  return {
    subject: lang === 'de'
      ? `Deine Anmeldung ist eingegangen: ${title}`
      : `We've received your registration: ${title}`,
    template: {
      id: `event-received-${lang}`,
      variables: {
        EVENT_TITLE: title,
        EVENT_DATE: formatEventDate(event.iso, lang),
        EVENT_TIME: event.time,
        EVENT_LOCATION: event.location
      }
    }
  };
}

// Returns { subject, html } ({ subject, template } for events) or null if formType/lang is unrecognized (caller
// should skip sending the auto-reply rather than throw). The newsletter has
// no auto-reply here: it gets newsletterConfirmEmail() instead.
export function confirmationFor(formType, lang, event) {
  if (formType === 'event') return eventConfirmation(lang, event);
  const entry = COPY[formType];
  if (!entry) return null;
  const localized = entry[lang] || entry.en;
  return { subject: localized.subject, html: wrap(localized.body) };
}
