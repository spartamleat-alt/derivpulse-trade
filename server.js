require('dotenv').config({ path: '.env.local' });
require('dotenv').config();

const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Pool } = require('pg');

const app = express();
const PORT = process.env.PORT || 3000;

const publicDir = path.join(__dirname, 'public');
const indexHtmlPath = path.join(publicDir, 'index.html');

const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false }
    })
  : null;

app.use(express.json());
app.use(express.static(publicDir));

async function initDatabase() {
  if (!pool) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS traders (
      id SERIAL PRIMARY KEY,
      identifier TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      provider TEXT NOT NULL,
      demo_balance NUMERIC(12, 2) NOT NULL DEFAULT 10000.00,
      real_balance NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

app.get('/api/health', async (req, res) => {
  if (!pool) {
    return res.json({ ok: true, dbConfigured: false });
  }
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, dbConfigured: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/neon-config', (req, res) => {
  res.json({
    authUrl: process.env.NEON_AUTH_BASE_URL || process.env.NEXT_PUBLIC_NEON_AUTH_URL || ''
  });
});

app.post('/api/traders/sync', async (req, res) => {
  if (!pool) {
    return res.status(503).json({ error: 'DATABASE_URL is not configured' });
  }
  try {
    const { identifier, name, provider } = req.body;
    if (!identifier) {
      return res.status(400).json({ error: 'identifier is required' });
    }
    const { rows } = await pool.query(
      `
      INSERT INTO traders (identifier, name, provider)
      VALUES ($1, $2, $3)
      ON CONFLICT (identifier)
      DO UPDATE SET name = COALESCE(NULLIF(EXCLUDED.name, ''), traders.name)
      RETURNING id, identifier, name, provider, demo_balance, real_balance, created_at;
      `,
      [String(identifier).trim(), String(name || 'Trader').trim(), String(provider || 'Email').trim()]
    );
    res.json({ trader: rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/traders/balances', async (req, res) => {
  if (!pool) {
    return res.status(503).json({ error: 'DATABASE_URL is not configured' });
  }
  try {
    const { identifier, demoBalance, realBalance } = req.body;
    if (!identifier) {
      return res.status(400).json({ error: 'identifier is required' });
    }
    const { rows } = await pool.query(
      `
      UPDATE traders
      SET demo_balance = COALESCE($2, demo_balance),
          real_balance = COALESCE($3, real_balance)
      WHERE identifier = $1
      RETURNING id, identifier, name, provider, demo_balance, real_balance;
      `,
      [
        String(identifier).trim(),
        typeof demoBalance === 'number' ? demoBalance : null,
        typeof realBalance === 'number' ? realBalance : null
      ]
    );
    if (!rows.length) {
      return res.status(404).json({ error: 'Trader not found' });
    }
    res.json({ trader: rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'Jaredtindi1@gmail.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'ADMIN-2026';
const activeAdminTokens = new Set();

app.post('/api/admin/login', (req, res) => {
  const { email, password } = req.body;
  if (
    email &&
    email.toLowerCase() === ADMIN_EMAIL.toLowerCase() &&
    password === ADMIN_PASSWORD
  ) {
    const token = crypto.randomBytes(24).toString('hex');
    activeAdminTokens.add(token);
    return res.json({ token, email: ADMIN_EMAIL });
  }
  return res.status(401).json({ error: 'Invalid admin credentials' });
});

app.get('*', (req, res) => {
  if (!fs.existsSync(indexHtmlPath)) {
    return res.status(404).send('Missing public/index.html');
  }
  res.sendFile(indexHtmlPath);
});

initDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`DerivPulse running on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Database startup error:', err);
    process.exit(1);
  });
