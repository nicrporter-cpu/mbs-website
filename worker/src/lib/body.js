// Reads a request body up to a size limit and parses it as form data. Larger
// bodies are cut off while streaming, before the Worker holds them in memory.

export const MAX_BODY_BYTES = 21 * 1024 * 1024; // two 10 MB files plus the text fields

export class BodyTooLarge extends Error {}

export async function readFormData(request, maxBytes = MAX_BODY_BYTES) {
  const declared = Number(request.headers.get('Content-Length'));
  if (declared > maxBytes) throw new BodyTooLarge();
  if (!request.body) return new FormData();

  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new BodyTooLarge();
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  return new Response(body, { headers: { 'Content-Type': request.headers.get('Content-Type') || '' } }).formData();
}
