const express = require('express');
const bcrypt = require('bcryptjs');
const { query, logAudit } = require('../db/pool');
const { authenticateToken, signToken } = require('../middleware/auth');
const { asyncHandler, HttpError } = require('../middleware/errorHandler');
const { requireFields, isValidEmail } = require('../utils/validation');

const router = express.Router();

// POST /api/auth/login
router.post(
  '/login',
  asyncHandler(async (req, res) => {
    requireFields(req.body, ['email', 'password']);
    const email = String(req.body.email).trim().toLowerCase();
    const password = String(req.body.password);

    if (!isValidEmail(email)) {
      throw new HttpError(400, 'Please enter a valid email address.');
    }

    const { rows } = await query(
      `SELECT id, full_name, email, phone, role, password_hash, is_active
       FROM users
       WHERE lower(email) = $1`,
      [email]
    );

    if (!rows.length) {
      throw new HttpError(401, 'Invalid email or password.');
    }

    const user = rows[0];
    if (!user.is_active) {
      throw new HttpError(403, 'Your account has been deactivated. Contact an administrator.');
    }

    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      throw new HttpError(401, 'Invalid email or password.');
    }

    await query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
    await logAudit({ query }, {
      userId: user.id,
      action: 'LOGIN',
      entityType: 'user',
      entityId: user.id,
      details: { role: user.role },
    });

    const token = signToken(user);
    const settingsRes = await query('SELECT restaurant_name, currency_symbol, tax_rate_percent, cgst_percent, sgst_percent, service_charge_percent FROM restaurant_settings WHERE id = 1');

    res.json({
      token,
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        phone: user.phone,
        role: user.role,
      },
      settings: settingsRes.rows[0] || null,
    });
  })
);

// GET /api/auth/me
router.get(
  '/me',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const settingsRes = await query('SELECT * FROM restaurant_settings WHERE id = 1');
    res.json({
      user: req.user,
      settings: settingsRes.rows[0] || null,
    });
  })
);

// POST /api/auth/change-password
router.post(
  '/change-password',
  authenticateToken,
  asyncHandler(async (req, res) => {
    requireFields(req.body, ['currentPassword', 'newPassword']);
    const { currentPassword, newPassword } = req.body;
    if (String(newPassword).length < 6) {
      throw new HttpError(400, 'New password must be at least 6 characters.');
    }

    const { rows } = await query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
    if (!rows.length) {
      throw new HttpError(404, 'User not found.');
    }

    const ok = await bcrypt.compare(String(currentPassword), rows[0].password_hash);
    if (!ok) {
      throw new HttpError(400, 'Current password is incorrect.');
    }

    const newHash = await bcrypt.hash(String(newPassword), 10);
    await query('UPDATE users SET password_hash = $1 WHERE id = $2', [newHash, req.user.id]);
    await logAudit({ query }, {
      userId: req.user.id,
      action: 'CHANGE_PASSWORD',
      entityType: 'user',
      entityId: req.user.id,
    });

    res.json({ message: 'Password updated successfully.' });
  })
);

// POST /api/auth/logout
router.post(
  '/logout',
  authenticateToken,
  asyncHandler(async (req, res) => {
    await logAudit({ query }, {
      userId: req.user.id,
      action: 'LOGOUT',
      entityType: 'user',
      entityId: req.user.id,
    });
    res.json({ message: 'Logged out.' });
  })
);

module.exports = router;
