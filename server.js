require('dotenv').config();
const express = require('express');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'Jaredtindi1@gmail.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const API_SECRET_KEY = process.env.API_SECRET_KEY || '';
const activeAdminTokens = new Set();

// Optional backend route using your secret key from Render Environment Variables
app.get('/api/provider-status', (req, res) => {
  res.json({
    apiKeyConfigured: Boolean(API_SECRET_KEY),
    adminConfigured: Boolean(ADMIN_PASSWORD)
  });
});

// Server-side Admin Login
app.post('/api/admin/login', (req, res) => {
  const { email, password } = req.body;
  if (!ADMIN_PASSWORD) {
    return res.status(500).json({ error: 'ADMIN_PASSWORD not configured on Render' });
  }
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
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`DerivPulse running on port ${PORT}`);
});
