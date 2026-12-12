const express = require('express');
const controller = require('../controllers/authController');
const { requireSession } = require('../../security/authMiddleware');

const router = express.Router();

router.post('/google', controller.googleSignIn);
router.post('/pin/set', requireSession, controller.setPin);
router.post('/pin/verify', requireSession, controller.verifyPin);
// MFA: enrollment and verification are separate so a new secret is not trusted before a valid code.
router.post('/mfa/setup', requireSession, controller.setupMfa);
router.post('/mfa/enable', requireSession, controller.enableMfa);
router.post('/mfa/verify', requireSession, controller.verifyMfa);
router.post('/mfa/disable', requireSession, controller.disableMfa);
router.get('/me', requireSession, controller.me);

module.exports = router;
// module 1, feature 1 by @Adnan Akib
