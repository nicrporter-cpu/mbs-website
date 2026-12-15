// Compares two strings through their SHA-256 hashes, so the time taken says
// nothing about how much of the secret matched.
export async function safeEqual(given, expected) {
  const hash = text => crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
  const [a, b] = (await Promise.all([hash(given), hash(expected)])).map(buffer => new Uint8Array(buffer));
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}
