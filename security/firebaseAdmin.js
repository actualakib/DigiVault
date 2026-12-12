const admin = require('firebase-admin');
const DEFAULT_FIREBASE_PROJECT_ID = 'digivault-2026';
const TOKEN_VERIFIER_APP_NAME = 'digivault-token-verifier';
const USER_MANAGEMENT_APP_NAME = 'digivault-user-management';

function getProjectId() {
  const configuredProjectId = process.env.FIREBASE_PROJECT_ID?.trim();
  if (!configuredProjectId || configuredProjectId === 'your-firebase-project-id') {
    return DEFAULT_FIREBASE_PROJECT_ID;
  }
  return configuredProjectId;
}

function getAdmin() {
  const existingApp = admin.apps.find((app) => app.name === TOKEN_VERIFIER_APP_NAME);
  if (existingApp) {
    return existingApp;
  }

  return admin.initializeApp(
    { projectId: getProjectId() },
    TOKEN_VERIFIER_APP_NAME
  );
}

function getUserManagementAdmin() {
  const existingApp = admin.apps.find((app) => app.name === USER_MANAGEMENT_APP_NAME);
  if (existingApp) {
    return existingApp;
  }

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();
  if (!clientEmail || !privateKey) {
    throw new Error('Firebase user management requires FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY.');
  }

  return admin.initializeApp({
    credential: admin.credential.cert({
      projectId: getProjectId(),
      clientEmail,
      privateKey
    })
  }, USER_MANAGEMENT_APP_NAME);
}

async function verifyGoogleIdToken(idToken) {
  const decoded = await getAdmin().auth().verifyIdToken(idToken);
  return {
    firebaseUid: decoded.uid,
    email: decoded.email,
    displayName: decoded.name || null,
    photoUrl: decoded.picture || null,
    emailVerified: decoded.email_verified || false
  };
}

async function deleteFirebaseUser(firebaseUid) {
  await getUserManagementAdmin().auth().deleteUser(firebaseUid);
}

module.exports = { getAdmin, verifyGoogleIdToken, deleteFirebaseUser };
