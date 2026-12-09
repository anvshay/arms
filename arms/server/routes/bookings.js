import express from 'express';
import { pool, q } from '../db.js';
import { verifyJWT, requireRole } from '../middleware/auth.js';
import { handleRouteError } from '../middleware/errors.js';

const router = express.Router();
router.use(verifyJWT, requireRole('customer'));

// S6: My bookings
router.get('/', async (req, res) => {
  try {
    const result = await q(
      `SELECT v.*,
              (SELECT json_agg(DISTINCT jsonb_build_object(
                 'flight_number', f.flight_number,
                 'origin', ao.iata_code,
                 'destination', ad.iata_code,
                 'scheduled_departure', f.scheduled_departure,
                 'origin_timezone', ao.timezone
               ))
                 FROM ticket t
                 JOIN flight f ON f.flight_id = t.flight_id
                 JOIN airport ao ON ao.airport_id = f.origin_airport_id
                 JOIN airport ad ON ad.airport_id = f.destination_airport_id
                WHERE t.booking_id = v.booking_id) AS flights
         FROM v_booking_summary v
        WHERE v.booked_by = $1
        ORDER BY v.booking_date DESC`,
      [req.user.userId]
    );
    return res.json({ bookings: result.rows });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S5: Create booking + tickets + optional payment in one transaction
router.post('/', async (req, res) => {
  const { flightId, passengers, contact, payment } = req.body;
  if (!flightId || !Array.isArray(passengers) || passengers.length === 0) {
    return res.status(400).json({ error: 'Flight and at least one passenger are required' });
  }
  if (!contact?.email) {
    return res.status(400).json({ error: 'Contact email is required' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // ARMS is PKR-only: every fare, fee and refund is in rupees, so the client cannot pick a currency.
    const bookingRes = await client.query(
      'CALL sp_create_booking($1, $2, $3, $4, NULL)',
      [req.user.userId, contact.email.trim(), contact.phone || null, 'PKR']
    );
    const bookingId = bookingRes.rows[0].p_booking_id;

    for (const item of passengers) {
      await client.query(
        'CALL sp_add_ticket($1, $2, $3, $4, NULL)',
        [bookingId, Number(item.passengerId), Number(flightId), Number(item.fareClassId)]
      );
    }

    if (payment && Number(payment.amount) > 0) {
      const pStatus = payment.simulateFail ? 'failed' : 'completed';
      const txnRef = `TXN-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      await client.query(
        'CALL sp_make_payment($1, $2, $3, $4, $5, NULL, NULL)',
        [bookingId, Number(payment.amount), payment.method || 'credit_card', txnRef, pStatus]
      );
    }

    await client.query('COMMIT');

    const summary = await q('SELECT * FROM v_booking_summary WHERE booking_id = $1', [bookingId]);
    return res.status(201).json({ booking: summary.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return handleRouteError(res, err);
  } finally {
    client.release();
  }
});

// S7: Booking detail (tickets, payments, refunds, special requests)
router.get('/:id', async (req, res) => {
  const bookingId = Number(req.params.id);
  try {
    const bookingRes = await q(
      'SELECT * FROM booking WHERE booking_id = $1 AND booked_by = $2',
      [bookingId, req.user.userId]
    );
    if (bookingRes.rowCount === 0) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    const ticketsRes = await q(
      `SELECT t.*, p.first_name, p.last_name, p.passport_number, p.passport_expiry,
              fc.name AS fare_class_name, fc.is_refundable, fc.baggage_allowance_kg,
              f.flight_number, f.scheduled_departure, f.scheduled_arrival, f.status AS flight_status,
              f.gate, f.terminal,
              ao.iata_code AS origin_code, ao.city AS origin_city, ao.timezone AS origin_timezone,
              ad.iata_code AS dest_code, ad.city AS dest_city, ad.timezone AS dest_timezone,
              r.refund_id, r.status AS refund_status, r.refund_amount, r.cancellation_fee, r.rejection_reason
         FROM ticket t
         JOIN passenger p ON p.passenger_id = t.passenger_id
         JOIN fare_class fc ON fc.fare_class_id = t.fare_class_id
         JOIN flight f ON f.flight_id = t.flight_id
         JOIN airport ao ON ao.airport_id = f.origin_airport_id
         JOIN airport ad ON ad.airport_id = f.destination_airport_id
         LEFT JOIN refund r ON r.ticket_id = t.ticket_id AND r.refund_type <> 'duplicate_payment'
        WHERE t.booking_id = $1
        ORDER BY t.ticket_id`,
      [bookingId]
    );

    const paymentsRes = await q(
      'SELECT * FROM payment WHERE booking_id = $1 ORDER BY payment_date DESC, payment_id DESC',
      [bookingId]
    );

    const reqRes = await q(
      `SELECT sr.*
         FROM special_request sr
         JOIN ticket t ON t.ticket_id = sr.ticket_id
        WHERE t.booking_id = $1
        ORDER BY sr.request_id DESC`,
      [bookingId]
    );

    return res.json({
      booking: bookingRes.rows[0],
      tickets: ticketsRes.rows,
      payments: paymentsRes.rows,
      specialRequests: reqRes.rows,
    });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S7: Pay remaining balance (with optional simulateFail)
router.post('/:id/payments', async (req, res) => {
  const bookingId = Number(req.params.id);
  const { amount, method, simulateFail } = req.body;
  try {
    const owner = await q(
      'SELECT booking_id FROM booking WHERE booking_id = $1 AND booked_by = $2',
      [bookingId, req.user.userId]
    );
    if (owner.rowCount === 0) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    const pStatus = simulateFail ? 'failed' : 'completed';
    const txnRef = `TXN-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    const r = await q(
      'CALL sp_make_payment($1, $2, $3, $4, $5, NULL, NULL)',
      [bookingId, Number(amount), method || 'credit_card', txnRef, pStatus]
    );
    const updated = await q('SELECT * FROM booking WHERE booking_id = $1', [bookingId]);
    return res.status(201).json({ paymentId: r.rows[0].p_payment_id, booking: updated.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S7: Add special request to a ticket
router.post('/:id/special-requests', async (req, res) => {
  const bookingId = Number(req.params.id);
  const { ticketId, requestType, notes } = req.body;
  try {
    const check = await q(
      `SELECT t.ticket_id
         FROM ticket t
         JOIN booking b ON b.booking_id = t.booking_id
        WHERE t.ticket_id = $1 AND b.booking_id = $2 AND b.booked_by = $3`,
      [Number(ticketId), bookingId, req.user.userId]
    );
    if (check.rowCount === 0) {
      return res.status(404).json({ error: 'Ticket not found on this booking' });
    }
    const result = await q(
      'INSERT INTO special_request (ticket_id, request_type, notes) VALUES ($1, $2, $3) RETURNING *',
      [Number(ticketId), requestType, notes?.trim() || null]
    );
    return res.status(201).json({ specialRequest: result.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

export default router;
