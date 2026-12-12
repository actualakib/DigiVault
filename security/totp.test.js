process.env.ENCRYPTION_KEY = 'test-only-mfa-encryption-key';

const assert = require('node:assert/strict');
const test = require('node:test');
const { decryptSecret, encryptSecret, verifyCode } = require('./totp');

test('TOTP validates the RFC 6238 SHA-1 test vector with six digits', () => {
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  assert.equal(verifyCode(secret, '287082', 59000), 1);
  assert.equal(verifyCode(secret, '287083', 59000), null);
});

test('MFA secrets are encrypted and can be decrypted with the configured key', () => {
  const secret = 'JBSWY3DPEHPK3PXP';
  const encrypted = encryptSecret(secret);
  assert.notEqual(encrypted, secret);
  assert.equal(decryptSecret(encrypted), secret);
});
