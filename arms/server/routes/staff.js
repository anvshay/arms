import express from 'express';
import { pool, q } from '../db.js';
import { verifyJWT, requireRole } from '../middleware/auth.js';
import { handleRouteError } from '../middleware/errors.js';

const router = express.Router();
router.use(verifyJWT, requireRole('staff', 'admin'));

// S10: Lookup booking by booking reference or passenger passport number
// A passport can match several bookings: `matches` lists them all and the optional ?bookingId=
// picks which one is returned in detail (default: the most recent).
router.get('/booking/:ref', async (req, res) => {
  const ref = req.params.ref.trim().toUpperCase();
  const wantedId = Number(req.query.bookingId) || null;
  try {
    const bookingsRes = await q(
      `SELECT DISTINCT b.*
         FROM booking b
         LEFT JOIN ticket t ON t.booking_id = b.booking_id
         LEFT JOIN passenger p ON p.passenger_id = t.passenger_id
        WHERE UPPER(b.booking_reference) = $1
           OR UPPER(p.passport_number) = $1
        ORDER BY b.booking_date DESC`,
      [ref]
    );
    if (bookingsRes.rowCount === 0) {
      return res.status(404).json({ error: `No booking found matching "${ref}"` });
    }
    const matches = bookingsRes.rows;
    const booking = matches.find((b) => b.booking_id === wantedId) || matches[0];
    const ticketsRes = await q(
      `SELECT t.*, p.first_name, p.last_name, p.passport_number, p.passport_expiry,
              fc.name AS fare_class_name, fc.baggage_allowance_kg,
              f.flight_number, f.scheduled_departure, f.scheduled_arrival, f.status AS flight_status,
              f.gate, f.terminal,
              ao.iata_code AS origin_code, ao.timezone AS origin_timezone,
              ad.iata_code AS dest_code
         FROM ticket t
         JOIN passenger p ON p.passenger_id = t.passenger_id
         JOIN fare_class fc ON fc.fare_class_id = t.fare_class_id
         JOIN flight f ON f.flight_id = t.flight_id
         JOIN airport ao ON ao.airport_id = f.origin_airport_id
         JOIN airport ad ON ad.airport_id = f.destination_airport_id
        WHERE t.booking_id = $1
        ORDER BY t.ticket_id`,
      [booking.booking_id]
    );

    const ticketIds = ticketsRes.rows.map((t) => t.ticket_id);
    let baggage = [];
    if (ticketIds.length > 0) {
      const bagRes = await q(
        'SELECT * FROM baggage WHERE ticket_id = ANY($1::int[]) ORDER BY baggage_id DESC',
        [ticketIds]
      );
      baggage = bagRes.rows;
    }

    return res.json({
      booking,
      tickets: ticketsRes.rows,
      baggage,
      matches: matches.map((b) => ({
        booking_id: b.booking_id,
        booking_reference: b.booking_reference,
        status: b.status,
        booking_date: b.booking_date,
        total_amount: b.total_amount,
        currency_code: b.currency_code,
      })),
    });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S11: Check-in passenger with seat assignment
router.post('/checkin', async (req, res) => {
  const { ticketId, seatNumber } = req.body;
  try {
    await q('CALL sp_check_in($1, $2, $3)', [
      Number(ticketId),
      req.user.userId,
      seatNumber?.trim()?.toUpperCase() || null,
    ]);
    const updated = await q('SELECT * FROM ticket WHERE ticket_id = $1', [Number(ticketId)]);
    return res.json({ ticket: updated.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S11 / Section 4: Board checked-in passenger
router.post('/board', async (req, res) => {
  const { ticketId } = req.body;
  try {
    await q('CALL sp_board_passenger($1, $2)', [Number(ticketId), req.user.userId]);
    const updated = await q('SELECT * FROM ticket WHERE ticket_id = $1', [Number(ticketId)]);
    return res.json({ ticket: updated.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S11: Ticket context for the seat map: which flight, and which cabin the fare class may sit in
router.get('/tickets/:id/seat-context', async (req, res) => {
  const ticketId = Number(req.params.id);
  try {
    const result = await q(
      `SELECT t.ticket_id, t.flight_id, t.seat_number, t.ticket_status, t.check_in_status,
              p.first_name || ' ' || p.last_name AS passenger_name,
              fc.name AS fare_class_name, fn_fare_cabin(fc.name) AS cabin,
              f.flight_number
         FROM ticket t
         JOIN passenger p   ON p.passenger_id = t.passenger_id
         JOIN fare_class fc ON fc.fare_class_id = t.fare_class_id
         JOIN flight f      ON f.flight_id = t.flight_id
        WHERE t.ticket_id = $1`,
      [ticketId]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'Ticket not found' });
    return res.json({ ticket: result.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S12: Get baggage for a ticket
router.get('/baggage/:ticketId', async (req, res) => {
  const ticketId = Number(req.params.ticketId);
  try {
    const result = await q(
      'SELECT * FROM baggage WHERE ticket_id = $1 ORDER BY baggage_id DESC',
      [ticketId]
    );
    return res.json({ baggage: result.rows });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S12: Tag & weigh baggage (excess_fee calculated by trigger T9)
router.post('/baggage', async (req, res) => {
  const { ticketId, tagNumber, weightKg, baggageType } = req.body;
  try {
    const tag = tagNumber?.trim()?.toUpperCase() || `BAG-${Date.now().toString().slice(-8)}`;
    const r = await q(
      'CALL sp_add_baggage($1, $2, $3, $4, $5, NULL)',
      [Number(ticketId), req.user.userId, tag, Number(weightKg), baggageType || 'checked']
    );
    const created = await q('SELECT * FROM baggage WHERE baggage_id = $1', [r.rows[0].p_baggage_id]);
    return res.status(201).json({ baggage: created.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S12: Update baggage status
router.put('/baggage/:id/status', async (req, res) => {
  const baggageId = Number(req.params.id);
  const { status } = req.body;
  try {
    const result = await q(
      'UPDATE baggage SET status = $1, handled_by = $2 WHERE baggage_id = $3 RETURNING *',
      [status, req.user.userId, baggageId]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Baggage record not found' });
    }
    return res.json({ baggage: result.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S13: Pending refund queue
router.get('/refunds', async (_req, res) => {
  try {
    const result = await q('SELECT * FROM v_pending_refunds');
    return res.json({ refunds: result.rows });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S13: Approve or reject refund
router.post('/refunds/:id/decision', async (req, res) => {
  const refundId = Number(req.params.id);
  const { approve, rejectionReason } = req.body;
  try {
    await q('CALL sp_process_refund($1, $2, $3, $4)', [
      refundId,
      req.user.userId,
      Boolean(approve),
      approve ? null : rejectionReason?.trim() || null,
    ]);
    const updated = await q('SELECT * FROM refund WHERE refund_id = $1', [refundId]);
    return res.json({ refund: updated.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S14: Flight operations board
router.get('/flights', async (_req, res) => {
  try {
    const result = await q(
      `SELECT f.*,
              ao.iata_code AS origin_code, ao.city AS origin_city, ao.timezone AS origin_timezone,
              ad.iata_code AS dest_code, ad.city AS dest_city, ad.timezone AS dest_timezone,
              a.registration_number, ty.manufacturer || ' ' || ty.model AS aircraft_model,
              ty.total_seats, ty.min_crew_required,
              COUNT(DISTINCT fc.crew_id)::INT AS crew_assigned,
              COUNT(DISTINCT t.ticket_id) FILTER (WHERE t.ticket_status IN ('active','used'))::INT AS tickets_sold,
              COUNT(DISTINCT t.ticket_id) FILTER (WHERE t.check_in_status = 'checked_in' AND t.ticket_status = 'active')::INT AS checked_in_count
         FROM flight f
         JOIN airport ao ON ao.airport_id = f.origin_airport_id
         JOIN airport ad ON ad.airport_id = f.destination_airport_id
         JOIN aircraft a ON a.aircraft_id = f.aircraft_id
         JOIN aircraft_type ty ON ty.type_id = a.type_id
         LEFT JOIN flight_crew fc ON fc.flight_id = f.flight_id
         LEFT JOIN ticket t ON t.flight_id = f.flight_id
        GROUP BY f.flight_id, ao.airport_id, ad.airport_id, a.aircraft_id, ty.type_id
        ORDER BY f.scheduled_departure DESC`
    );
    return res.json({ flights: result.rows });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S14: Update flight status (or cancel via sp_cancel_flight)
router.put('/flights/:id/status', async (req, res) => {
  const flightId = Number(req.params.id);
  const { status, gate, terminal } = req.body;
  const staffId = req.user.role === 'staff' ? req.user.userId : null;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (status === 'cancelled') {
      await client.query('CALL sp_cancel_flight($1, $2)', [flightId, staffId]);
    } else {
      const updated = await client.query(
        `UPDATE flight
            SET status           = $1,
                last_updated_by  = COALESCE($2, last_updated_by),
                gate             = COALESCE($3, gate),
                terminal         = COALESCE($4, terminal),
                actual_departure = CASE WHEN $5::boolean AND actual_departure IS NULL THEN now() ELSE actual_departure END,
                actual_arrival   = CASE WHEN $6::boolean AND actual_arrival   IS NULL THEN now() ELSE actual_arrival   END
          WHERE flight_id = $7
          RETURNING *`,
        [status, staffId, gate || null, terminal || null, status === 'departed', status === 'arrived', flightId]
      );
      if (updated.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Flight not found' });
      }
    }
    await client.query('COMMIT');
    const finalRes = await q('SELECT * FROM flight WHERE flight_id = $1', [flightId]);
    return res.json({ flight: finalRes.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return handleRouteError(res, err);
  } finally {
    client.release();
  }
});

// S14: Report flight delay (trigger T13 flips status scheduled -> delayed)
router.post('/delays', async (req, res) => {
  const { flightId, delayMinutes, reason } = req.body;
  try {
    const result = await q(
      `INSERT INTO flight_delay (flight_id, reported_by, delay_minutes, reason)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [Number(flightId), req.user.userId, Number(delayMinutes), reason?.trim()]
    );
    return res.status(201).json({ delay: result.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S14: View tickets owed delay assistance + issued assistance
router.get('/assistance/due', async (_req, res) => {
  try {
    const dueRes = await q('SELECT * FROM v_delay_assistance_due ORDER BY delay_minutes DESC, flight_id');
    const issuedRes = await q(
      `SELECT pa.*, t.ticket_id, p.first_name || ' ' || p.last_name AS passenger_name, f.flight_number
         FROM passenger_assistance pa
         JOIN ticket t ON t.ticket_id = pa.ticket_id
         JOIN passenger p ON p.passenger_id = t.passenger_id
         JOIN flight f ON f.flight_id = t.flight_id
        ORDER BY pa.issued_at DESC
        LIMIT 30`
    );
    return res.json({ due: dueRes.rows, issued: issuedRes.rows });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S14: Issue passenger assistance
router.post('/assistance', async (req, res) => {
  const { ticketId, delayId, assistanceType, cost } = req.body;
  try {
    const result = await q(
      `INSERT INTO passenger_assistance (ticket_id, delay_id, issued_by, assistance_type, cost)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [Number(ticketId), delayId ? Number(delayId) : null, req.user.userId, assistanceType, Number(cost || 0)]
    );
    return res.status(201).json({ assistance: result.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

export default router;
