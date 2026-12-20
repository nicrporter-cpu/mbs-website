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

// An access token for the service account in env.GOOGLE_SERVICE_ACCOUNT_B64.
// Valid for an hour, so one token serves every call of a request or cron run.
export async function sheetsToken(env) {
  let serviceAccount;
  try {
    serviceAccount = JSON.parse(atob(env.GOOGLE_SERVICE_ACCOUNT_B64));
  } catch (e) {
    // JSON.parse quotes part of its input in its message, which here is the
    // private key. Replace the error so that text is never logged.
    throw new ProviderError('google_credentials_invalid');
  }
  return getAccessToken(serviceAccount);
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
// tab: 'Join' | 'Events' | 'Contact' | 'Newsletter' | 'Newsletter-Abmeldungen'
// — must match an existing tab name in the target Sheet (see worker/README.md
// step 3).
// row: array of cell values, left to right.
// accessToken: optional, from sheetsToken(); fetched here if left out.
export async function appendRow(env, spreadsheetId, tab, row, accessToken) {
  const token = accessToken || await sheetsToken(env);

  const range = encodeURIComponent(`${tab}!A:Z`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ values: [row.map(asPlainText)] })
  });
  if (!res.ok) {
    await discardBody(res);
    throw new ProviderError('sheets_append_failed', res.status);
  }
}

// ---- Reading and deleting rows (used by ../retention.js) -------------------
//
// These errors carry only the API call and the HTTP status, never Google's
// response text, so a log line can't contain cell contents.
export class SheetsError extends Error {
  constructor(call, status) {
    super(`Sheets ${call} failed: ${status}`);
    this.name = 'SheetsError';
    this.call = call;
    this.status = status;
    // A log code such as 'sheets_values_get_failed' (see log.js).
    this.code = `sheets_${call.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_failed`;
  }
}

const API = 'https://sheets.googleapis.com/v4/spreadsheets';

async function sheetsCall(call, token, url, init = {}) {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers || {}) }
  });
  if (!res.ok) throw new SheetsError(call, res.status);
  return res.json();
}

// A tab's numeric sheetId (needed by batchUpdate), its number of grid rows and
// of frozen rows, found by the tab's title.
export async function getTab(token, spreadsheetId, tab) {
  const fields = 'sheets.properties(sheetId,title,gridProperties(rowCount,frozenRowCount))';
  const url = `${API}/${encodeURIComponent(spreadsheetId)}?fields=${encodeURIComponent(fields)}`;
  const data = await sheetsCall('spreadsheets.get', token, url);
  const sheet = (data.sheets || []).find(s => s.properties && s.properties.title === tab);
  if (!sheet || !Number.isInteger(sheet.properties.sheetId)) throw new SheetsError('spreadsheets.get', 'tab_not_found');
  const grid = sheet.properties.gridProperties || {};
  return { sheetId: sheet.properties.sheetId, rowCount: grid.rowCount || 0, frozenRowCount: grid.frozenRowCount || 0 };
}

// All rows of a tab, header included. Dates and times come back as serial
// numbers (days since 1899-12-30, in the Sheet's wall-clock time), so they
// don't depend on the Sheet's locale or display format. `columns` narrows the
// read, e.g. 'F:F' for one column.
export async function getRows(token, spreadsheetId, tab, columns = 'A:Z') {
  const range = encodeURIComponent(`${tab}!${columns}`);
  const url = `${API}/${encodeURIComponent(spreadsheetId)}/values/${range}` +
    '?majorDimension=ROWS&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER';
  const data = await sheetsCall('values.get', token, url);
  return data.values || [];
}

// The 0-based row indexes (header = 0) of the rows whose cell in `column`
// (a letter, e.g. 'F') passes `match`. The row numbers come from the range
// Google says it returned, so leading empty rows can't shift them.
export async function findRows(token, spreadsheetId, tab, column, match) {
  const range = encodeURIComponent(`${tab}!${column}:${column}`);
  const url = `${API}/${encodeURIComponent(spreadsheetId)}/values/${range}` +
    '?majorDimension=ROWS&valueRenderOption=UNFORMATTED_VALUE';
  const data = await sheetsCall('values.get', token, url);
  const values = data.values || [];
  if (!values.length) return [];
  const start = /![A-Z]+(\d+)(?::|$)/.exec(String(data.range || ''));
  if (!start) throw new SheetsError('values.get', 'range_unknown');
  const first = Number(start[1]) - 1;
  const rows = [];
  values.forEach((row, i) => {
    if (first + i >= 1 && Array.isArray(row) && match(row[0])) rows.push(first + i);
  });
  return rows;
}

// Groups 0-based row indexes into contiguous blocks, last block first, so each
// deletion leaves the indexes of the blocks still to come unchanged.
export function deleteRequests(sheetId, rowIndexes) {
  const sorted = [...new Set(rowIndexes)].sort((a, b) => b - a);
  const requests = [];
  for (const index of sorted) {
    if (!Number.isInteger(index) || index < 1) throw new Error('refusing to delete the header row or an invalid index');
    const last = requests[requests.length - 1];
    if (last && last.deleteDimension.range.startIndex === index + 1) {
      last.deleteDimension.range.startIndex = index;
    } else {
      requests.push({ deleteDimension: { range: { sheetId, dimension: 'ROWS', startIndex: index, endIndex: index + 1 } } });
    }
  }
  return requests;
}

// Deletes the given rows (0-based, header = 0, never deleted) in one
// batchUpdate. Google applies a batchUpdate completely or not at all.
// tabInfo: what getTab() returned. Sheets refuses to delete every row below
// the frozen ones, so in that case one empty row is added at the end first
// (which doesn't move any of the rows to delete).
export async function deleteRows(token, spreadsheetId, tabInfo, rowIndexes) {
  const requests = deleteRequests(tabInfo.sheetId, rowIndexes);
  if (!requests.length) return;
  const remaining = tabInfo.rowCount - new Set(rowIndexes).size;
  if (remaining - tabInfo.frozenRowCount < 1) {
    requests.unshift({ appendDimension: { sheetId: tabInfo.sheetId, dimension: 'ROWS', length: 1 } });
  }
  await sheetsCall('batchUpdate', token, `${API}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({ requests })
  });
}

// Reads several ranges (e.g. 'Newsletter!A:F') in one call. Returns one array
// of rows per range, in the same order. Dates come back as serial numbers
// (see lib/time.js), other cells as their raw values. Throws if a tab is
// missing, so a setup mistake is not mistaken for an empty list.
export async function readRanges(env, spreadsheetId, ranges, accessToken) {
  const token = accessToken || await sheetsToken(env);
  const params = new URLSearchParams();
  for (const range of ranges) params.append('ranges', range);
  params.set('valueRenderOption', 'UNFORMATTED_VALUE');
  params.set('dateTimeRenderOption', 'SERIAL_NUMBER');
  params.set('majorDimension', 'ROWS');
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?${params}`;

  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    await discardBody(res);
    throw new ProviderError('sheets_read_failed', res.status);
  }
  const data = await res.json();
  const valueRanges = Array.isArray(data.valueRanges) ? data.valueRanges : [];
  if (valueRanges.length !== ranges.length) throw new ProviderError('sheets_read_incomplete');
  return valueRanges.map(r => (Array.isArray(r.values) ? r.values : []));
}
