// Internal notification emails, sent to env.NOTIFY_TO_EMAIL. English only
// (read by the board, not the submitter) — see the plan's decision table.

import { emailLayout, heading } from './layout.js';

function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

// Same ICC layout as the emails to members, English footer.
function wrap(title, rowsHtml) {
  return emailLayout(`${heading(esc(title))}
    <table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%">${rowsHtml}</table>`, 'en');
}

function row(label, value) {
  if (!value) return '';
  return `<tr><td style="font-weight:bold;vertical-align:top;width:34%;padding:8px 14px 8px 0;border-bottom:1px solid #E0E6E2">${esc(label)}</td><td style="vertical-align:top;padding:8px 0;border-bottom:1px solid #E0E6E2">${value}</td></tr>`;
}

export function joinNotification(formData, files) {
  const rows = [
    row('Name', `${esc(formData.get('firstname'))} ${esc(formData.get('lastname'))}`),
    row('Email', esc(formData.get('email'))),
    row('University', esc(formData.get('university'))),
    row('Level', esc(formData.get('level'))),
    row('Programme', esc(formData.get('studyprogram'))),
    row('Preferred language', esc(formData.get('language'))),
    row('Motivation', esc(formData.get('motivation')).replace(/\n/g, '<br>')),
    row('Interests', esc(formData.get('interests')).replace(/\n/g, '<br>')),
    row('CV', files.cv ? `<a href="${esc(files.cv.url)}">${esc(files.cv.name)}</a>` : '&ndash;'),
    row('Enrollment certificate', files.enrollment ? `<a href="${esc(files.enrollment.url)}">${esc(files.enrollment.name)}</a>` : '&ndash;')
  ].join('');
  return wrap('New membership application', rows);
}

// Deliberately minimal: the details stay in the Sheet, so there are fewer
// copies of personal data to delete.
export function eventNotification(formData, event, spreadsheetId) {
  const sheetUrl = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/edit`;
  const rows = [
    row('Event', `${esc(event.de.title)} (${esc(event.id)})`),
    row('Name', `${esc(formData.get('firstname'))} ${esc(formData.get('lastname'))}`),
    row('Details', `<a href="${sheetUrl}">Open the Sheet</a>`)
  ].join('');
  return wrap('New event registration', rows);
}

export function contactNotification(formData) {
  const rows = [
    row('Name', `${esc(formData.get('firstname'))} ${esc(formData.get('lastname'))}`),
    row('Email', esc(formData.get('email'))),
    row('I’m a…', esc(formData.get('role'))),
    row('Message', esc(formData.get('message')).replace(/\n/g, '<br>'))
  ].join('');
  return wrap('New contact form message', rows);
}
