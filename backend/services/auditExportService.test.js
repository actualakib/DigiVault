const assert = require('node:assert/strict');
const test = require('node:test');
const { PDFDocument } = require('pdf-lib');
const { createAuditCsv, createAuditPdf } = require('./auditExportService');

test('CSV export safely quotes fields and neutralizes spreadsheet formulas', () => {
  const csv = createAuditCsv([{
    id: 7,
    created_at: '2026-12-12 10:00:00',
    feature: 'security, settings',
    action: 'pin_change_failed',
    metadata: '=HYPERLINK("https://example.test","open, file")',
    ip_address: '127.0.0.1'
  }]);

  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"security, settings"'));
  assert.ok(csv.includes(`"'=HYPERLINK(""https://example.test"",""open, file"")"`));
});

test('PDF export creates a valid multi-page document for long audit data', async () => {
  const pdf = await createAuditPdf([{
    id: 1,
    created_at: '2026-12-12 10:00:00',
    feature: 'security',
    action: 'audit_export',
    metadata: 'long-entry '.repeat(5000),
    ip_address: '127.0.0.1'
  }]);
  const document = await PDFDocument.load(pdf);

  assert.ok(document.getPageCount() > 1);
});
