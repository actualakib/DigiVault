const express = require('express');
const controller = require('../controllers/profileController');
const { requireSession, requirePinVerified } = require('../../security/authMiddleware');

const router = express.Router();

router.use(requireSession);

// MFA: all account-management screens require both configured factors, not only vault APIs.
router.get('/', requirePinVerified, controller.getProfile);
router.put('/', requirePinVerified, controller.updateProfile);
router.get('/audit-logs/file-activity', requirePinVerified, controller.getFileActivityLogs);
// Require a verified PIN before allowing a user to export sensitive audit records.
router.get('/audit-logs/export', requirePinVerified, controller.exportAuditLogs);
router.get('/audit-logs', requirePinVerified, controller.getAuditLogs);
router.get('/backup', requirePinVerified, controller.exportBackup);
router.post('/change-pin', requirePinVerified, controller.changePin);
router.delete('/', requirePinVerified, controller.deleteAccount);

module.exports = router;
