import express from 'express';
import bcrypt from 'bcrypt';
import { pool, q } from '../db.js';
import { signToken, verifyJWT } from '../middleware/auth.js';
import { handleRouteError } from '../middleware/errors.js';
import { emailError, firstError, passwordError, usernameError } from '../middleware/validate.js';

const router = express.Router();

// S2: Register customer account
router.post('/register', async (req, res) => {
  const { username, password, firstName, lastName, email, phone } = req.body;
  if (!username || !password || !firstName || !lastName || !email) {
    return res.status(400).json({ error: 'All required fields must be provided' });
  }
  const invalid = firstError(usernameError(username), passwordError(password), emailError(email));
  if (invalid) return res.status(400).json({ error: invalid });
  const client = await pool.connect();
  try {
    const hash = await bcrypt.hash(password, 10);
    await client.query('BEGIN');
    const r = await client.query(
      'CALL sp_register_customer($1, $2, $3, $4, $5, $6, NULL)',
      [username.trim(), hash, firstName.trim(), lastName.trim(), email.trim(), phone || null]
    );
    await client.query('COMMIT');
    const userId = r.rows[0].p_user_id;
    const token = signToken({ userId, role: 'customer' });
    return res.status(201).json({
      token,
      user: {
        user_id: userId,
        username: username.trim(),
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        email: email.trim(),
        phone: phone || null,
        user_role: 'customer',
      },
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return handleRouteError(res, err);
  } finally {
    client.release();
  }
});

// S3: Login
router.post('/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required' });
  }
  try {
    const result = await q(
      `SELECT user_id, username, password_hash, user_role, first_name, last_name, email, phone
         FROM user_account
        WHERE username = $1 AND is_active = TRUE`,
      [username.trim()]
    );
    if (result.rowCount === 0) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }
    const user = result.rows[0];
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }
    await q('UPDATE user_account SET last_login = now() WHERE user_id = $1', [user.user_id]);
    const token = signToken({ userId: user.user_id, role: user.user_role });
    const { password_hash: _ph, ...safeUser } = user;
    return res.json({ token, user: safeUser });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// Current authenticated user + subtype details
router.get('/me', verifyJWT, async (req, res) => {
  try {
    const result = await q(
      `SELECT u.user_id, u.username, u.first_name, u.last_name, u.email, u.phone,
              u.user_role, u.is_active, u.created_at, u.last_login,
              c.preferred_payment_method, c.registration_date,
              s.employee_number AS staff_employee_number, s.position AS staff_position, s.airport_id AS staff_airport_id,
              cr.crew_role, cr.license_number, cr.license_expiry, cr.status AS crew_status, cr.base_airport_id,
              a.employee_number AS admin_employee_number, a.department, a.access_level
         FROM user_account u
         LEFT JOIN customer c ON c.user_id = u.user_id
         LEFT JOIN staff s    ON s.user_id = u.user_id
         LEFT JOIN crew cr    ON cr.user_id = u.user_id
         LEFT JOIN admin a    ON a.user_id = u.user_id
        WHERE u.user_id = $1`,
      [req.user.userId]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    return res.json({ user: result.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S9: Update own contact info
router.put('/me', verifyJWT, async (req, res) => {
  const { firstName, lastName, email, phone, preferredPaymentMethod } = req.body;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const updated = await client.query(
      `UPDATE user_account
          SET first_name = COALESCE($1, first_name),
              last_name  = COALESCE($2, last_name),
              email      = COALESCE($3, email),
              phone      = $4
        WHERE user_id = $5
        RETURNING user_id, username, first_name, last_name, email, phone, user_role`,
      [firstName?.trim() || null, lastName?.trim() || null, email?.trim() || null, phone ?? null, req.user.userId]
    );
    if (req.user.role === 'customer' && preferredPaymentMethod !== undefined) {
      await client.query(
        'UPDATE customer SET preferred_payment_method = $1 WHERE user_id = $2',
        [preferredPaymentMethod || null, req.user.userId]
      );
    }
    await client.query('COMMIT');
    return res.json({ user: updated.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return handleRouteError(res, err);
  } finally {
    client.release();
  }
});

export default router;
