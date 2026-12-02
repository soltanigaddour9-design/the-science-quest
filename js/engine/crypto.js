// AES-GCM encryption for the question bank (works in browsers and Node 20+).
// The public website only ever contains the encrypted bank; the host decrypts it with the teacher passphrase.
const enc = new TextEncoder();
const dec = new TextDecoder();
const subtle = () => (globalThis.crypto && globalThis.crypto.subtle) || null;

export const normalisePass = (p) => String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const b64 = (buf) => {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function deriveKey(pass, salt, iterations) {
  const s = subtle();
  if (!s) throw new Error('Secure crypto is unavailable. Open the site over https.');
  const base = await s.importKey('raw', enc.encode(normalisePass(pass)), 'PBKDF2', false, ['deriveKey']);
  return s.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptJSON(obj, pass, iterations = 150000) {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(pass, salt, iterations);
  const data = await subtle().encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj)));
  return { format: 'sq-bank', v: 1, kdf: 'PBKDF2-SHA256', iterations, salt: b64(salt), iv: b64(iv), data: b64(data) };
}

export async function decryptJSON(payload, pass) {
  if (!payload || payload.format !== 'sq-bank') throw new Error('Not a Science Quest bank file.');
  const key = await deriveKey(pass, unb64(payload.salt), payload.iterations);
  try {
    const plain = await subtle().decrypt({ name: 'AES-GCM', iv: unb64(payload.iv) }, key, unb64(payload.data));
    return JSON.parse(dec.decode(plain));
  } catch {
    throw new Error('Wrong passphrase.');
  }
}
