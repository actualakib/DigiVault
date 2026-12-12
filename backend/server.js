require('dotenv').config();
const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const { execute } = require('../database/db');
const { ensureMfaColumns } = require('../database/mfaMigration');

const authRoutes = require('./routes/auth');
const personalVaultRoutes = require('./routes/personalVault');
const financialVaultRoutes = require('./routes/financialVault');
const quickRecordsRoutes = require('./routes/quickRecords');
const passwordManagerRoutes = require('./routes/passwordManager');
const certificatesRoutes = require('./routes/certificates');
const fileConverterRoutes = require('./routes/fileConverter');
const customCategoriesRoutes = require('./routes/customCategories');
const profileRoutes = require('./routes/profile');

const app = express();

const configuredOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

if (configuredOrigins.length === 0) {
  configuredOrigins.push('*');
}

if (process.env.RENDER_EXTERNAL_URL) {
  configuredOrigins.push(process.env.RENDER_EXTERNAL_URL);
}

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || configuredOrigins.length === 0 || configuredOrigins.includes('*') || configuredOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(null, false);
  }
}));
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

app.use('/api/auth', authRoutes);
app.use('/api/personal-vault', personalVaultRoutes);
app.use('/api/financial-vault', financialVaultRoutes);
app.use('/api/quick-records', quickRecordsRoutes);
app.use('/api/password-manager', passwordManagerRoutes);
app.use('/api/certificates', certificatesRoutes);
app.use('/api/file-converter', fileConverterRoutes);
app.use('/api/custom-categories', customCategoriesRoutes);
app.use('/api/profile', profileRoutes);
app.use(express.static(path.join(__dirname, '../frontend')));

app.use((err, req, res, next) => {
  const status = err.status || 500;
  res.status(status).json({ error: err.message || 'Unexpected server error' });
});

const schema = fs.readFileSync(path.join(__dirname, '../database/schema.sql'), 'utf8');
execute(schema);

const PORT = process.env.PORT || 4000;
// MFA: wait until existing databases have the MFA columns before accepting sign-in and vault requests.
ensureMfaColumns().then(() => {
  app.listen(PORT, () => {
    console.log(`DigiVault is running at http://localhost:${PORT}`);
  });
}).catch((err) => {
  console.error('Database migration failed:', err.message);
  process.exitCode = 1;
});

module.exports = app;
