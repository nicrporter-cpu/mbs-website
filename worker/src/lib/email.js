// Thin wrapper around Resend's HTTP API. https://resend.com/docs/api-reference/emails/send-email

import { ProviderError, discardBody } from './log.js';

const RESEND_URL = 'https://api.resend.com/emails';

// opts: { to, subject, replyTo?, attachments?, idempotencyKey? } plus either html or template. `to` can be a
// string or string[]. template is { id, variables }: id is the alias of a
// published Resend template. Resend rejects html and template together.
export async function sendEmail(env, opts) {
  const res = await fetch(RESEND_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      ...(opts.idempotencyKey ? { 'Idempotency-Key': opts.idempotencyKey } : {})
    },
    body: JSON.stringify({
      from: env.FROM_EMAIL,
      to: opts.to,
      subject: opts.subject,
      ...(opts.template ? { template: opts.template } : { html: opts.html }),
      ...(opts.attachments ? { attachments: opts.attachments } : {}),
      ...(opts.replyTo ? { reply_to: opts.replyTo } : {})
    })
  });
  // Resend's error text can quote the recipient, so it is never put into the
  // error. The status is enough to tell a limit (429) from other failures.
  if (!res.ok) {
    await discardBody(res);
    throw new ProviderError('resend_send_failed', res.status);
  }
  return res.json();
}
