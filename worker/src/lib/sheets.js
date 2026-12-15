// Appends a row to a Google Sheet using a service account, authenticated by
// hand-signing a JWT with the Workers runtime's native Web Crypto API. The
// `googleapis` npm package needs Node built-ins that don't exist in Workers,
// so this talks to Google's REST endpoints directly instead. See the plan's
// decision table for why.
//
// env.GOOGLE_SERVICE_ACCOUNT_B64 must be the *entire* downloaded service-
// account JSON key file, base64-encoded as one line (e.g.
// `base64 -i key.json | tr -d '\n'` on macOS/Linux), set via
// `wrangler secret put GOOGLE_SERVICE_ACCOUNT_B64`.

import { ProviderError, discardBody } from './log.js';

const SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

function base64UrlEncode(bytes) {
  let binary = '';
  const arr = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes;
  for (let i = 0; i < arr.length; i++) binary += String.fromCharCode(arr[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function textToBase64Url(text) {
  return base64UrlEncode(new TextEncoder().encode(text));
}

function pemToArrayBuffer(pem) {
  const clean = pem
    .replace(/-----BEGIN PRIVATE KEY-----/, '')
    .replace(/-----END PRIVATE KEY-----/, '')
    .replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function getAccessToken(serviceAccount) {
  const header = { alg: 'RS256', typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: serviceAccount.client_email,
    scope: SCOPE,
    aud: TOKEN_URL,
    exp: now + 3600,
    iat: now
  };

  const unsigned = `${textToBase64Url(JSON.stringify(header))}.${textToBase64Url(JSON.stringify(claims))}`;

  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(serviceAccount.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(unsigned)
  );

  const jwt = `${unsigned}.${base64UrlEncode(signature)}`;

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt
    })
  });
  // Google's error text is never put into the error: see ProviderError.
  if (!res.ok) {
    await discardBody(res);
    throw new ProviderError('google_token_failed', res.status);
  }
  const data = await res.json();
  return data.access_token;
}

// USER_ENTERED makes Sheets parse each value as if it were typed. That is what
// turns the timestamp into a date, but it would also run submitted text such as
// "=IMPORTXML(…)" as a formula, read "+49 151 …" as one, and drop the leading
// zero of "0151 …". A leading apostrophe marks those values as plain text.
// What may come before the sign is treated broadly: whitespace (tab, CR, LF),
// other control characters (NUL…) and invisible format characters (zero-width
// space, bidi overrides), as is the full-width form of each sign (＝＋－＠).
// A needless apostrophe costs nothing; a missed formula runs in the Sheet.
const NEEDS_QUOTE = /^[\s\p{Cc}\p{Cf}]*(?:[=+\-@'\uff1d\uff0b\uff0d\uff20]|0\d)/u;

export function asPlainText(value) {
  const text = String(value == null ? '' : value);
  return NEEDS_QUOTE.test(text) ? `'${text}` : text;
}

// spreadsheetId: the Sheet to write to; event registrations have their own.
// tab: 'Join' | 'Events' | 'Contact' | 'Newsletter' — must match an existing tab name
// in the target Sheet (see worker/README.md step 3).
// row: array of cell values, left to right.
export async function appendRow(env, spreadsheetId, tab, row) {
  let serviceAccount;
  try {
    serviceAccount = JSON.parse(atob(env.GOOGLE_SERVICE_ACCOUNT_B64));
  } catch (e) {
    // JSON.parse quotes part of its input in its message, which here is the
    // private key. Replace the error so that text is never logged.
    throw new ProviderError('google_credentials_invalid');
  }
  const accessToken = await getAccessToken(serviceAccount);

  const range = encodeURIComponent(`${tab}!A:Z`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ values: [row.map(asPlainText)] })
  });
  if (!res.ok) {
    await discardBody(res);
    throw new ProviderError('sheets_append_failed', res.status);
  }
}
