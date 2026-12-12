const crypto = require('node:crypto');

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const CODE_DIGITS = 6;
const STEP_SECONDS = 30;

function encodeBase32(buffer) {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

function decodeBase32(secret) {
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const character of secret.replace(/=+$/g, '').toUpperCase()) {
    const index = BASE32_ALPHABET.indexOf(character);
    if (index < 0) throw new Error('Invalid authenticator secret');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function encryptionKey() {
  if (!process.env.ENCRYPTION_KEY) throw new Error('ENCRYPTION_KEY is required to protect MFA secrets');
  return crypto.createHash('sha256').update(process.env.ENCRYPTION_KEY).digest();
}

// MFA: encrypt each TOTP secret with AES-256-GCM so database access alone cannot reveal it.
function encryptSecret(secret) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64url')).join('.');
}

function decryptSecret(encryptedSecret) {
  const [iv, tag, encrypted] = encryptedSecret.split('.').map((part) => Buffer.from(part, 'base64url'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}

function generateSecret() {
  // MFA: generate a cryptographically random Base32 secret compatible with authenticator apps.
  return encodeBase32(crypto.randomBytes(20));
}

function getCounter(timestampMs) {
  return Math.floor(timestampMs / (STEP_SECONDS * 1000));
}

function generateCode(secret, counter) {
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));
  const digest = crypto.createHmac('sha1', decodeBase32(secret)).update(counterBuffer).digest();
  const offset = digest[digest.length - 1] & 15;
  const binary = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % (10 ** CODE_DIGITS)).padStart(CODE_DIGITS, '0');
}

// MFA: accept a small clock-skew window, but return the exact counter for one-time use.
function verifyCode(secret, code, timestampMs = Date.now()) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null;
  const currentCounter = getCounter(timestampMs);
  for (let counter = currentCounter - 1; counter <= currentCounter + 1; counter += 1) {
    if (counter < 0) continue;
    const expected = generateCode(secret, counter);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(code))) return counter;
  }
  return null;
}

function getOtpAuthUri(secret, accountName) {
  const label = encodeURIComponent(`DigiVault:${accountName}`);
  const issuer = encodeURIComponent('DigiVault');
  return `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=${CODE_DIGITS}&period=${STEP_SECONDS}`;
}

module.exports = { decryptSecret, encryptSecret, generateSecret, getOtpAuthUri, verifyCode };
