const { PDFDocument, StandardFonts } = require('pdf-lib');

const CSV_COLUMNS = ['ID', 'Timestamp', 'Feature', 'Action', 'Metadata', 'IP Address'];

function formatValue(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function csvCell(value) {
  const text = formatValue(value);
  // Prefix formula-like values so spreadsheet software treats them as text.
  const safeText = /^[\t\r\n ]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}

// Quote every cell and add a UTF-8 BOM so spreadsheet apps read the CSV consistently.
function createAuditCsv(logs) {
  const rows = [CSV_COLUMNS, ...logs.map((log) => [
    log.id,
    log.created_at,
    log.feature,
    log.action,
    log.metadata,
    log.ip_address
  ])];
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

// Standard PDF fonts have limited character support, so normalize log data before drawing.
function printableValue(value) {
  return formatValue(value)
    .replace(/\s+/g, ' ')
    .replace(/[^\x20-\x7E]/g, '?');
}

// Wrap text to the embedded font's measured width so long audit details stay inside the page.
function wrapText(text, font, fontSize, maxWidth) {
  const lines = [];
  let line = '';
  for (let word of text.split(' ')) {
    while (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
      let chunk = '';
      let index = 0;
      while (index < word.length && font.widthOfTextAtSize(chunk + word[index], fontSize) <= maxWidth) {
        chunk += word[index];
        index += 1;
      }
      if (line) {
        lines.push(line);
        line = '';
      }
      lines.push(chunk);
      word = word.slice(index);
    }

    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

async function createAuditPdf(logs) {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const fontSize = 9;
  const lineHeight = 12;
  const margin = 44;
  const maxWidth = 612 - margin * 2;
  let page;
  let y;

  // Start each page with a title; the caller adds new pages as the content fills up.
  function addPage() {
    page = document.addPage([612, 792]);
    y = 792 - margin;
    page.drawText('DigiVault Security and Audit Logs', {
      x: margin,
      y,
      size: 14,
      font
    });
    y -= 26;
  }

  addPage();
  const rows = logs.length ? logs : [null];
  for (const log of rows) {
    const entryLines = log ? [
      `#${printableValue(log.id)} | ${printableValue(log.created_at)} | ${printableValue(log.feature)} | ${printableValue(log.action)}`,
      `IP address: ${printableValue(log.ip_address) || '(not recorded)'}`,
      `Metadata: ${printableValue(log.metadata) || '(none)'}`,
      ''
    ] : ['No audit logs were found.'];

    for (const entryLine of entryLines) {
      for (const line of wrapText(entryLine, font, fontSize, maxWidth)) {
        if (y < margin + lineHeight) addPage();
        page.drawText(line, { x: margin, y, size: fontSize, font });
        y -= lineHeight;
      }
    }
  }

  return document.save();
}

module.exports = { createAuditCsv, createAuditPdf };
