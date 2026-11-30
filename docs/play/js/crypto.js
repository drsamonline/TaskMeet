/*
 * TaskMeet — optional vault encryption.
 *
 * Off by default. When it is on, the vault is stored as an envelope:
 *
 *   { format: 'taskmeet-vault-encrypted', version: 1,
 *     kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: 310000, salt: base64 },
 *     iv: base64, ciphertext: base64 }
 *
 * PBKDF2-SHA-256 at 310,000 iterations derives a 256-bit key; AES-GCM encrypts the
 * sealed vault. The passphrase never leaves the device and is never stored — which
 * means losing it loses the vault. The app says so before it turns encryption on.
 *
 * Public surface: window.TaskMeetCrypto
 *   .isEnvelope(text) -> boolean
 *   .encrypt(plaintext, passphrase) -> envelope JSON string
 *   .decrypt(text, passphrase) -> plaintext   (throws WrongPassphrase)
 *   .iterations
 */
(() => {
  'use strict';

  const ITERATIONS = 310000;
  const FORMAT = 'taskmeet-vault-encrypted';
  const VERSION = 1;

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  function subtle() {
    const api = globalThis.crypto && globalThis.crypto.subtle;
    if (!api) throw new Error('This browser has no Web Crypto, so the vault cannot be encrypted here.');
    return api;
  }

  function toBase64(bytes) {
    let binary = '';
    const view = new Uint8Array(bytes);
    for (let index = 0; index < view.length; index += 1) binary += String.fromCharCode(view[index]);
    return btoa(binary);
  }

  function fromBase64(text) {
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  }

  function isEnvelope(text) {
    if (typeof text !== 'string' || !text.trim().startsWith('{')) return false;
    try {
      const parsed = JSON.parse(text);
      return Boolean(parsed && parsed.format === FORMAT && parsed.version === VERSION && parsed.ciphertext && parsed.kdf);
    } catch (_) {
      return false;
    }
  }

  async function deriveKey(passphrase, salt, iterations) {
    const material = await subtle().importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    return subtle().deriveKey(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function encrypt(plaintext, passphrase) {
    if (typeof passphrase !== 'string' || passphrase.length < 8) {
      throw new Error('Use at least eight characters. A short passphrase is the whole security of this file.');
    }
    const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(passphrase, salt, ITERATIONS);
    const ciphertext = await subtle().encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(plaintext));
    return JSON.stringify({
      format: FORMAT,
      version: VERSION,
      kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: ITERATIONS, salt: toBase64(salt) },
      iv: toBase64(iv),
      ciphertext: toBase64(ciphertext)
    });
  }

  function wrongPassphrase() {
    const error = new Error('That passphrase does not open this vault.');
    error.name = 'WrongPassphrase';
    return error;
  }

  async function decrypt(text, passphrase) {
    if (!isEnvelope(text)) throw new Error('That is not an encrypted TaskMeet vault.');
    const envelope = JSON.parse(text);
    const iterations = Number(envelope.kdf.iterations) || ITERATIONS;
    try {
      const key = await deriveKey(passphrase, fromBase64(envelope.kdf.salt), iterations);
      const plaintext = await subtle().decrypt(
        { name: 'AES-GCM', iv: fromBase64(envelope.iv) },
        key,
        fromBase64(envelope.ciphertext)
      );
      return decoder.decode(plaintext);
    } catch (_) {
      // AES-GCM cannot tell a wrong key from a damaged file; both fail the tag check.
      throw wrongPassphrase();
    }
  }

  window.TaskMeetCrypto = { isEnvelope, encrypt, decrypt, iterations: ITERATIONS, format: FORMAT };
})();
