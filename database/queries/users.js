const { query } = require('../db');

async function findByFirebaseUid(firebaseUid) {
  const result = await query('SELECT * FROM users WHERE firebase_uid = $1', [firebaseUid]);
  return result.rows[0] || null;
}

async function findById(id) {
  const result = await query('SELECT * FROM users WHERE id = $1', [id]);
  return result.rows[0] || null;
}

async function createUser({ firebaseUid, email, displayName, photoUrl }) {
  const result = await query(
    `INSERT INTO users (firebase_uid, email, display_name, photo_url, last_login_at)
     VALUES ($1, $2, $3, $4, now())
     RETURNING *`,
    [firebaseUid, email, displayName || null, photoUrl || null]
  );
  return result.rows[0];
}

async function touchLastLogin(id) {
  await query('UPDATE users SET last_login_at = now() WHERE id = $1', [id]);
}

async function setPinHash(id, pinHash) {
  const result = await query(
    `UPDATE users SET pin_hash = $2, pin_set_at = now() WHERE id = $1 RETURNING *`,
    [id, pinHash]
  );
  return result.rows[0];
}

// MFA: keep the authenticator secret encrypted in the user record and track used codes to stop replay.
async function setMfaSecret(id, secret) {
  await query('UPDATE users SET mfa_secret = $2, mfa_enabled = 0, mfa_last_counter = NULL WHERE id = $1', [id, secret]);
}

async function enableMfa(id, counter) {
  const result = await query(
    `UPDATE users SET mfa_enabled = 1, mfa_last_counter = $2
     WHERE id = $1 AND mfa_secret IS NOT NULL RETURNING id`,
    [id, counter]
  );
  return result.rowCount > 0;
}

async function consumeMfaCounter(id, counter) {
  // MFA: the conditional update makes accepting a time-step one-time, including concurrent requests.
  const result = await query(
    `UPDATE users SET mfa_last_counter = $2
     WHERE id = $1 AND (mfa_last_counter IS NULL OR mfa_last_counter < $2) RETURNING id`,
    [id, counter]
  );
  return result.rowCount > 0;
}

async function disableMfa(id) {
  await query('UPDATE users SET mfa_secret = NULL, mfa_enabled = 0, mfa_last_counter = NULL WHERE id = $1', [id]);
}

async function updateProfile(id, { displayName, photoUrl }) {
  const result = await query(
    `UPDATE users SET display_name = COALESCE($2, display_name), photo_url = COALESCE($3, photo_url)
     WHERE id = $1 RETURNING *`,
    [id, displayName || null, photoUrl || null]
  );
  return result.rows[0];
}

async function deleteUser(id) {
  await query('DELETE FROM users WHERE id = $1', [id]);
}

module.exports = {
  findByFirebaseUid,
  findById,
  createUser,
  touchLastLogin,
  setPinHash,
  setMfaSecret,
  enableMfa,
  consumeMfaCounter,
  disableMfa,
  updateProfile,
  deleteUser
};
// module 1, feature 1 by @actualakib
