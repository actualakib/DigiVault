const { verifyGoogleIdToken } = require('../../security/firebaseAdmin');
const { issueSessionToken } = require('../../security/jwt');
const { isValidPin, hashPin, verifyPin } = require('../../security/pin');
const users = require('../../database/queries/users');
const financialVault = require('../../database/queries/financialVault');
const certificates = require('../../database/queries/certificates');
const { logAction } = require('../../security/audit');
const { decryptSecret, encryptSecret, generateSecret, getOtpAuthUri, verifyCode } = require('../../security/totp');

async function googleSignIn(req, res) {
  const { idToken } = req.body;
  if (!idToken) {
    return res.status(400).json({ error: 'idToken is required' });
  }
  try {
    const identity = await verifyGoogleIdToken(idToken);
    let user = await users.findByFirebaseUid(identity.firebaseUid);
    let isNewUser = false;

    if (!user) {
      user = await users.createUser({
        firebaseUid: identity.firebaseUid,
        email: identity.email,
        displayName: identity.displayName,
        photoUrl: identity.photoUrl
      });
      isNewUser = true;
      await financialVault.ensureDefaultFolders(user.id);
      await certificates.ensureDefaultFolders(user.id);
    } else {
      await users.touchLastLogin(user.id);
    }

    // MFA: Google proves identity first; the session remains incomplete until PIN (and MFA, if enabled) succeeds.
    const token = issueSessionToken({ userId: user.id, firebaseUid: user.firebase_uid, pinVerified: false, mfaVerified: false });

    await logAction({ user: { userId: user.id } }, {
      action: isNewUser ? 'account_created' : 'login',
      feature: 'auth',
      metadata: { method: 'google' }
    });

    return res.json({
      token,
      hasPin: !!user.pin_hash,
      hasMfa: !!user.mfa_enabled,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.display_name,
        photoUrl: user.photo_url
      }
    });
  } catch (err) {
    console.error('Google sign-in verification failed:', err);
    return res.status(401).json({ error: 'Google sign-in verification failed' });
  }
}

async function setPin(req, res) {
  const { pin } = req.body;
  if (!isValidPin(pin)) {
    return res.status(400).json({ error: 'PIN must be 4-8 digits' });
  }
  const existing = await users.findById(req.user.userId);
  if (existing.pin_hash) {
    return res.status(409).json({ error: 'PIN already set, use verify instead' });
  }
  const pinHash = await hashPin(pin);
  await users.setPinHash(req.user.userId, pinHash);
  // MFA: only skip the authenticator step for users who have not enrolled MFA.
  const token = issueSessionToken({
    userId: req.user.userId,
    firebaseUid: req.user.firebaseUid,
    pinVerified: true,
    mfaVerified: !existing.mfa_enabled
  });

  await logAction(req, { action: 'pin_set', feature: 'auth' });

  return res.json({ token, pinVerified: true, mfaRequired: !!existing.mfa_enabled });
}

async function verifyPinHandler(req, res) {
  const { pin } = req.body;
  const user = await users.findById(req.user.userId);
  if (!user.pin_hash) {
    return res.status(409).json({ error: 'No PIN set for this account' });
  }
  const valid = await verifyPin(pin, user.pin_hash);
  if (!valid) {
    await logAction(req, { action: 'pin_verify_failed', feature: 'auth' });
    return res.status(401).json({ error: 'Incorrect PIN' });
  }
  // MFA: the PIN-only token is not enough for enrolled users; a separate authenticator check is still required.
  const token = issueSessionToken({
    userId: req.user.userId,
    firebaseUid: req.user.firebaseUid,
    pinVerified: true,
    mfaVerified: !user.mfa_enabled
  });

  await logAction(req, { action: 'pin_verify_success', feature: 'auth' });

  return res.json({ token, pinVerified: true, mfaRequired: !!user.mfa_enabled });
}

// MFA: require a PIN-verified session before revealing a new authenticator setup secret.
async function setupMfa(req, res) {
  if (!req.user.pinVerified) return res.status(403).json({ error: 'Security PIN verification required' });
  const user = await users.findById(req.user.userId);
  if (user.mfa_enabled) return res.status(409).json({ error: 'MFA is already enabled' });

  const secret = generateSecret();
  await users.setMfaSecret(user.id, encryptSecret(secret));
  await logAction(req, { action: 'mfa_setup_started', feature: 'security' });
  return res.json({ secret, otpauthUri: getOtpAuthUri(secret, user.email) });
}

async function enableMfa(req, res) {
  if (!req.user.pinVerified) return res.status(403).json({ error: 'Security PIN verification required' });
  const { code } = req.body;
  const user = await users.findById(req.user.userId);
  if (!user.mfa_secret || user.mfa_enabled) {
    return res.status(409).json({ error: 'Start a new MFA setup before confirming' });
  }
  const secret = decryptSecret(user.mfa_secret);
  const counter = verifyCode(secret, code);
  if (counter === null) return res.status(401).json({ error: 'Invalid authenticator code' });
  // MFA: require proof of possession before marking enrollment enabled, and consume the confirmation code.
  if (!(await users.enableMfa(user.id, counter))) {
    return res.status(409).json({ error: 'MFA setup expired; start again' });
  }
  await logAction(req, { action: 'mfa_enabled', feature: 'security' });
  const token = issueSessionToken({
    userId: user.id,
    firebaseUid: user.firebase_uid,
    pinVerified: true,
    mfaVerified: true
  });
  return res.json({ token, hasMfa: true });
}

async function verifyMfa(req, res) {
  if (!req.user.pinVerified) return res.status(403).json({ error: 'Security PIN verification required' });
  const { code } = req.body;
  const user = await users.findById(req.user.userId);
  if (!user.mfa_enabled || !user.mfa_secret) {
    return res.status(409).json({ error: 'MFA is not enabled for this account' });
  }
  const counter = verifyCode(decryptSecret(user.mfa_secret), code);
  // MFA: consume the TOTP time-step atomically so a previously accepted code cannot be replayed.
  if (counter === null || !(await users.consumeMfaCounter(user.id, counter))) {
    await logAction(req, { action: 'mfa_verify_failed', feature: 'security' });
    return res.status(401).json({ error: 'Invalid or already used authenticator code' });
  }

  const token = issueSessionToken({
    userId: user.id,
    firebaseUid: user.firebase_uid,
    pinVerified: true,
    mfaVerified: true
  });
  await logAction(req, { action: 'mfa_verify_success', feature: 'security' });
  return res.json({ token, mfaVerified: true });
}

async function disableMfa(req, res) {
  if (!req.user.pinVerified || (req.user.hasMfa && !req.user.mfaVerified)) {
    return res.status(403).json({ error: 'Complete sign-in before disabling MFA' });
  }
  const { code } = req.body;
  const user = await users.findById(req.user.userId);
  if (!user.mfa_enabled || !user.mfa_secret) {
    return res.status(409).json({ error: 'MFA is not enabled for this account' });
  }
  const counter = verifyCode(decryptSecret(user.mfa_secret), code);
  // MFA: disabling requires a fresh valid authenticator code, not just an authenticated session.
  if (counter === null || !(await users.consumeMfaCounter(user.id, counter))) {
    return res.status(401).json({ error: 'Invalid or already used authenticator code' });
  }
  await users.disableMfa(user.id);
  await logAction(req, { action: 'mfa_disabled', feature: 'security' });
  return res.json({ hasMfa: false });
}

async function me(req, res) {
  const user = await users.findById(req.user.userId);
  return res.json({
    id: user.id,
    email: user.email,
    displayName: user.display_name,
    photoUrl: user.photo_url,
    hasPin: !!user.pin_hash,
    hasMfa: !!user.mfa_enabled,
    pinVerified: req.user.pinVerified,
    mfaVerified: req.user.mfaVerified
  });
}

module.exports = {
  googleSignIn,
  setPin,
  verifyPin: verifyPinHandler,
  setupMfa,
  enableMfa,
  verifyMfa,
  disableMfa,
  me
};
// module 1, feature 1 by @Adnan Akib
