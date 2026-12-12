const { execute, query } = require('./db');

// MFA: add the new user columns without breaking databases created before MFA was introduced.
async function ensureMfaColumns() {
  const { rows } = await query('PRAGMA table_info(users)');
  const existingColumns = new Set(rows.map((column) => column.name));
  const columns = [
    // MFA: these optional fields let older databases gain authenticator support without losing existing data.
    ['mfa_secret', 'TEXT'],
    ['mfa_enabled', 'INTEGER NOT NULL DEFAULT 0'],
    ['mfa_last_counter', 'INTEGER']
  ];

  for (const [name, definition] of columns) {
    if (!existingColumns.has(name)) {
      execute(`ALTER TABLE users ADD COLUMN ${name} ${definition}`);
    }
  }
}

module.exports = { ensureMfaColumns };
