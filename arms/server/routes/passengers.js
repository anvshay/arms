import express from 'express';
import { q } from '../db.js';
import { verifyJWT, requireRole } from '../middleware/auth.js';
import { handleRouteError } from '../middleware/errors.js';

const router = express.Router();
router.use(verifyJWT, requireRole('customer'));

// S4 & S8: List saved passengers (plus loyalty info if enrolled)
router.get('/', async (req, res) => {
  try {
    const result = await q(
      `SELECT p.*, la.loyalty_id, la.tier, la.miles_balance
         FROM passenger p
         LEFT JOIN loyalty_account la ON la.passenger_id = p.passenger_id
        WHERE p.saved_by_customer_id = $1 OR p.linked_user_id = $1
        ORDER BY p.passenger_id DESC`,
      [req.user.userId]
    );
    return res.json({ passengers: result.rows });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S4 & S8: Add passenger
router.post('/', async (req, res) => {
  const { firstName, lastName, dateOfBirth, gender, nationality, passportNumber, passportExpiry, email, phone } = req.body;
  try {
    const result = await q(
      `INSERT INTO passenger (
         first_name, last_name, date_of_birth, gender, nationality,
         passport_number, passport_expiry, email, phone, saved_by_customer_id
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING *`,
      [
        firstName?.trim(),
        lastName?.trim(),
        dateOfBirth,
        gender || null,
        nationality?.trim(),
        passportNumber?.trim()?.toUpperCase(),
        passportExpiry,
        email?.trim() || null,
        phone?.trim() || null,
        req.user.userId,
      ]
    );
    return res.status(201).json({ passenger: result.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S8: Edit saved passenger
router.put('/:id', async (req, res) => {
  const passengerId = Number(req.params.id);
  const { firstName, lastName, dateOfBirth, gender, nationality, passportNumber, passportExpiry, email, phone } = req.body;
  try {
    const result = await q(
      `UPDATE passenger
          SET first_name      = COALESCE($1, first_name),
              last_name       = COALESCE($2, last_name),
              date_of_birth   = COALESCE($3, date_of_birth),
              gender          = $4,
              nationality     = COALESCE($5, nationality),
              passport_number = COALESCE($6, passport_number),
              passport_expiry = COALESCE($7, passport_expiry),
              email           = $8,
              phone           = $9
        WHERE passenger_id = $10
          AND (saved_by_customer_id = $11 OR linked_user_id = $11)
        RETURNING *`,
      [
        firstName?.trim() || null,
        lastName?.trim() || null,
        dateOfBirth || null,
        gender || null,
        nationality?.trim() || null,
        passportNumber?.trim()?.toUpperCase() || null,
        passportExpiry || null,
        email?.trim() || null,
        phone?.trim() || null,
        passengerId,
        req.user.userId,
      ]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Passenger not found' });
    }
    return res.json({ passenger: result.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S8: Remove from saved passengers (keeps historical tickets intact)
router.delete('/:id', async (req, res) => {
  const passengerId = Number(req.params.id);
  try {
    const result = await q(
      `UPDATE passenger
          SET saved_by_customer_id = NULL
        WHERE passenger_id = $1 AND saved_by_customer_id = $2
        RETURNING passenger_id`,
      [passengerId, req.user.userId]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Saved passenger not found' });
    }
    return res.json({ removed: true, passenger_id: passengerId });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

export default router;
