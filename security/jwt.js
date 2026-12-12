const jwt = require('jsonwebtoken');

const SECRET = process.env.JWT_SECRET;
const EXPIRES_IN = process.env.JWT_EXPIRES_IN || '12h';

// MFA: carry PIN and authenticator completion separately so vault routes can enforce both.
function issueSessionToken({ userId, firebaseUid, pinVerified, mfaVerified }) {
  return jwt.sign({ userId, firebaseUid, pinVerified: !!pinVerified, mfaVerified: !!mfaVerified }, SECRET, { expiresIn: EXPIRES_IN });
}

function verifySessionToken(token) {
  return jwt.verify(token, SECRET);
}

module.exports = { issueSessionToken, verifySessionToken };
