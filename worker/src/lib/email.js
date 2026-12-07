// Thin wrapper around Resend's HTTP API. https://resend.com/docs/api-reference/emails/send-email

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
  if (!res.ok) {
    const error = new Error(`Resend send failed: ${res.status} ${await res.text()}`);
    error.status = res.status;
    throw error;
  }
  return res.json();
}
