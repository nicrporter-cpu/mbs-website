// Join-form file uploads (CV, enrollment certificate) -> R2. Files are never
// public; the board opens them through a signed link per file that expires
// (lib/filelink.js), checked by GET /files/:key in index.js.

import { EXTENSION } from './filetype.js';
import { signFileLink, linkDays } from './filelink.js';
import { LOG_EVENTS, logEvent, errorFields } from './log.js';

function safeName(name) {
  return String(name || 'file')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(-80); // keep it short; avoids absurd R2 key lengths
}

function randomId() {
  return crypto.randomUUID().slice(0, 8);
}

// The name the file is downloaded under: the applicant's name for it, with the
// extension replaced by the one for the type found in its bytes. A PDF named
// "cv.html" is therefore saved as "cv.pdf" and never opens as a web page.
export function downloadName(name, type) {
  const base = String(name || 'file').normalize('NFC').replace(/[\u0000-\u001f\u007f"\\/]/g, '').slice(0, 150);
  const stem = base.replace(/\.[^.]*$/, '') || 'file';
  return `${stem}.${EXTENSION[type] || 'bin'}`;
}

// The shape of every key storeJoinFiles creates. GET /files/ serves nothing else.
export const FILE_KEY_RE = /^join\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(cv|enrollment)-[0-9a-f]{8}-[A-Za-z0-9._-]{1,80}$/;

// env: the Worker's env (needs env.UPLOADS, the R2 binding).
// formData: parsed multipart body.
// submissionId: a per-request id, used to group a submission's files.
// fileTypes: { cv, enrollment }, the content types validate.js found in the files.
// baseUrl: the Worker's origin, for the links.
// Returns { cv: {key, url, name} | null, enrollment: ... } where `url` is the
// signed /files/:key?exp=...&sig=... link for the notification email and the
// Sheet. Without a usable FILE_LINK_SECRET nothing is stored and an error is
// thrown. If a file can't be stored, the files stored so far are deleted
// again and the error is passed on.
export async function storeJoinFiles(env, formData, submissionId, fileTypes, baseUrl) {
  const result = { cv: null, enrollment: null };
  const stored = [];

  try {
    for (const field of ['cv', 'enrollment']) {
      const file = formData.get(field);
      if (!file || typeof file !== 'object' || !file.size) continue;

      const type = fileTypes[field];
      const name = downloadName(file.name, type);
      const key = `join/${submissionId}/${field}-${randomId()}-${safeName(name)}`;
      // Signed before the upload, so a missing secret leaves nothing behind.
      const url = await signFileLink(env.FILE_LINK_SECRET, baseUrl, key, { days: linkDays(env.FILE_LINK_DAYS) });
      await env.UPLOADS.put(key, file.stream(), {
        httpMetadata: { contentType: type },
        customMetadata: { originalName: name }
      });
      stored.push(key);

      result[field] = { key, url, name };
    }
  } catch (e) {
    await deleteStoredFiles(env, stored);
    throw e;
  }

  return result;
}

export async function deleteStoredFiles(env, keys) {
  if (!keys.length) return;
  try {
    await env.UPLOADS.delete(keys);
  } catch (e) {
    logEvent(LOG_EVENTS.STORAGE_CLEANUP_FAILED, { name: errorFields(e).name });
  }
}

// Serves a stored file back, used by the GET /files/:key route in index.js.
export async function getStoredFile(env, key) {
  const object = await env.UPLOADS.get(key);
  if (!object) return null;
  return object;
}
