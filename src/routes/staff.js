const express = require('express');
const db = require('../db');
const { wrap, idParam, safeBack, setFlash } = require('../util');
const { requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireRole('staff'));

// Staff dashboard: departures from this staff member's airport
router.get(
  '/',
  wrap(async (req, res) => {
    // Q4: upcoming departures from the staff member's airport, with seats sold
    const { rows: flights } = await db.query(
      `SELECT f.flight_id, f.flight_number, f.scheduled_departure, f.status, f.gate,
              ad.iata_code AS destination, lf.tickets_sold, lf.capacity
         FROM flight f
         JOIN airport ad ON ad.airport_id = f.destination_airport_id
         JOIN v_flight_load_factor lf ON lf.flight_id = f.flight_id
        WHERE f.origin_airport_id = $1
          AND f.scheduled_departure BETWEEN now() - interval '1 day' AND now() + interval '14 days'
        ORDER BY f.scheduled_departure`,
      [req.session.user.airportId]
    );
    // Q19: refund requests waiting for a decision
    const pending = await db.query(`SELECT COUNT(*)::int AS n FROM refund WHERE status = 'requested'`);
    res.render('staff/dashboard', { flights, pendingRefunds: pending.rows[0].n });
  })
);

// Booking lookup: search by reference, plus the most recent bookings to click on
router.get(
  '/bookings',
  wrap(async (req, res) => {
    const ref = (req.query.ref || '').trim().toUpperCase();

    if (ref) {
      // Q5: find a booking by its reference code
      const found = await db.query('SELECT booking_id FROM booking WHERE booking_reference = $1', [ref]);
      if (found.rows[0]) return res.redirect(`/staff/bookings/${found.rows[0].booking_id}`);
      res.locals.flash = { type: 'error', msg: `No booking found with reference ${ref}.` };
    }

    // Q6: the 20 most recent bookings with their customer, via the v_booking_summary view
    const { rows: recent } = await db.query(
      `SELECT bs.booking_id, bs.booking_reference, bs.status, bs.total_amount, bs.outstanding_amount,
              bs.currency_code, bs.live_tickets, bs.booking_date,
              u.first_name || ' ' || u.last_name AS customer
         FROM v_booking_summary bs
         JOIN user_account u ON u.user_id = bs.booked_by
        ORDER BY bs.booking_date DESC, bs.booking_id DESC
        LIMIT 20`
    );
    res.render('staff/bookings', { recent, ref });
  })
);

// Booking detail: header, tickets and payments
router.get(
  '/bookings/:id',
  wrap(async (req, res) => {
    const id = idParam(req);
    if (!id) return res.status(404).render('error', { message: 'Booking not found.' });

    // Q7: booking header with the customer who made it
    const bookingResult = await db.query(
      `SELECT b.booking_id, b.booking_reference, b.status, b.total_amount, b.amount_paid,
              b.outstanding_amount, b.currency_code, b.booking_date, b.contact_email, b.contact_phone,
              u.first_name || ' ' || u.last_name AS customer
         FROM booking b
         JOIN user_account u ON u.user_id = b.booked_by
        WHERE b.booking_id = $1`,
      [id]
    );
    const booking = bookingResult.rows[0];
    if (!booking) return res.status(404).render('error', { message: 'Booking not found.' });

    // Q8: every ticket on the booking with passenger, flight and fare class
    const { rows: tickets } = await db.query(
      `SELECT t.ticket_id, t.seat_number, t.fare_amount, t.ticket_status, t.check_in_status, t.boarding_status,
              p.first_name || ' ' || p.last_name AS passenger, p.passport_number,
              f.flight_number, f.scheduled_departure, f.status AS flight_status,
              ao.iata_code AS origin, ad.iata_code AS destination, fc.name AS fare_class
         FROM ticket t
         JOIN passenger p  ON p.passenger_id = t.passenger_id
         JOIN flight f     ON f.flight_id = t.flight_id
         JOIN airport ao   ON ao.airport_id = f.origin_airport_id
         JOIN airport ad   ON ad.airport_id = f.destination_airport_id
         JOIN fare_class fc ON fc.fare_class_id = t.fare_class_id
        WHERE t.booking_id = $1
        ORDER BY f.scheduled_departure, t.ticket_id`,
      [id]
    );

    // Q9: payments on the booking (instalments and failed attempts included)
    const { rows: payments } = await db.query(
      `SELECT payment_id, amount, currency_code, payment_method, transaction_reference,
              payment_status, installment_number, payment_date
         FROM payment
        WHERE booking_id = $1
        ORDER BY payment_date, payment_id`,
      [id]
    );

    res.render('staff/booking_detail', { booking, tickets, payments, back: req.originalUrl });
  })
);

// Flight passenger list: who is booked, seated, checked in and boarded
router.get(
  '/flights/:id',
  wrap(async (req, res) => {
    const id = idParam(req);
    if (!id) return res.status(404).render('error', { message: 'Flight not found.' });

    // Q10: flight header with route and seats sold
    const flightResult = await db.query(
      `SELECT f.flight_id, f.flight_number, f.status, f.gate, f.terminal,
              f.scheduled_departure, f.scheduled_arrival,
              ao.iata_code AS origin, ad.iata_code AS destination,
              lf.tickets_sold, lf.capacity
         FROM flight f
         JOIN airport ao ON ao.airport_id = f.origin_airport_id
         JOIN airport ad ON ad.airport_id = f.destination_airport_id
         JOIN v_flight_load_factor lf ON lf.flight_id = f.flight_id
        WHERE f.flight_id = $1`,
      [id]
    );
    const flight = flightResult.rows[0];
    if (!flight) return res.status(404).render('error', { message: 'Flight not found.' });

    // Q11: passengers holding an active or used ticket on this flight
    const { rows: tickets } = await db.query(
      `SELECT t.ticket_id, t.seat_number, t.ticket_status, t.check_in_status, t.boarding_status,
              p.first_name || ' ' || p.last_name AS passenger,
              fc.name AS fare_class, b.booking_id, b.booking_reference
         FROM ticket t
         JOIN passenger p   ON p.passenger_id = t.passenger_id
         JOIN fare_class fc ON fc.fare_class_id = t.fare_class_id
         JOIN booking b     ON b.booking_id = t.booking_id
        WHERE t.flight_id = $1 AND t.ticket_status IN ('active', 'used')
        ORDER BY t.seat_number NULLS LAST, p.last_name, p.first_name`,
      [id]
    );
    res.render('staff/flight_detail', { flight, tickets, back: req.originalUrl });
  })
);

// Check in a passenger and assign a seat (BR16)
router.post(
  '/tickets/:id/checkin',
  wrap(async (req, res) => {
    const id = idParam(req);
    const back = safeBack(req.body.back);
    if (!id) return res.redirect(back);
    const seat = (req.body.seat || '').trim().toUpperCase() || null;
    try {
      // Q12: stored procedure; triggers check the ticket is active, the booking is fully paid,
      // the flight is open for check-in, and the seat is free (UNIQUE flight_id + seat_number)
      await db.query('CALL sp_check_in($1, $2, $3)', [id, req.session.user.id, seat]);
      setFlash(req, 'success', `Passenger checked in${seat ? ' in seat ' + seat : ''}.`);
    } catch (err) {
      setFlash(req, 'error', err.message);
    }
    res.redirect(back);
  })
);

// Mark a checked-in passenger as boarded
router.post(
  '/tickets/:id/board',
  wrap(async (req, res) => {
    const id = idParam(req);
    const back = safeBack(req.body.back);
    if (!id) return res.redirect(back);
    try {
      // Q13: only an active, checked-in ticket that has not boarded yet
      const result = await db.query(
        `UPDATE ticket
            SET boarding_status = 'boarded'
          WHERE ticket_id = $1
            AND ticket_status = 'active'
            AND check_in_status = 'checked_in'
            AND boarding_status = 'not_boarded'`,
        [id]
      );
      if (result.rowCount === 1) setFlash(req, 'success', 'Passenger marked as boarded.');
      else setFlash(req, 'error', 'Only checked-in passengers who have not boarded can be boarded.');
    } catch (err) {
      setFlash(req, 'error', err.message);
    }
    res.redirect(back);
  })
);

// Baggage for one ticket: list, tag and weigh new bags, update status, remove
router.get(
  '/tickets/:id/baggage',
  wrap(async (req, res) => {
    const id = idParam(req);
    if (!id) return res.status(404).render('error', { message: 'Ticket not found.' });

    // Q14: ticket, passenger, flight and the fare class baggage allowance (BR17)
    const ticketResult = await db.query(
      `SELECT t.ticket_id, t.seat_number, t.ticket_status, t.check_in_status,
              p.first_name || ' ' || p.last_name AS passenger,
              f.flight_number, f.scheduled_departure,
              fc.name AS fare_class, fc.baggage_allowance_kg,
              b.booking_id, b.booking_reference
         FROM ticket t
         JOIN passenger p   ON p.passenger_id = t.passenger_id
         JOIN flight f      ON f.flight_id = t.flight_id
         JOIN fare_class fc ON fc.fare_class_id = t.fare_class_id
         JOIN booking b     ON b.booking_id = t.booking_id
        WHERE t.ticket_id = $1`,
      [id]
    );
    const ticket = ticketResult.rows[0];
    if (!ticket) return res.status(404).render('error', { message: 'Ticket not found.' });

    // Q15: bags already tagged for this ticket and who handled them
    const { rows: bags } = await db.query(
      `SELECT bg.baggage_id, bg.tag_number, bg.weight_kg, bg.baggage_type, bg.status, bg.excess_fee,
              u.first_name || ' ' || u.last_name AS handled_by
         FROM baggage bg
         LEFT JOIN user_account u ON u.user_id = bg.handled_by
        WHERE bg.ticket_id = $1
        ORDER BY bg.baggage_id`,
      [id]
    );

    const checkedWeight = bags
      .filter((b) => b.baggage_type !== 'cabin')
      .reduce((sum, b) => sum + Number(b.weight_kg), 0);
    const totalFee = bags.reduce((sum, b) => sum + Number(b.excess_fee), 0);
    const suggestedTag = `${req.session.user.airportCode}${String(Date.now()).slice(-6)}`;

    res.render('staff/baggage', {
      ticket,
      bags,
      checkedWeight,
      totalFee,
      suggestedTag,
      back: req.originalUrl,
    });
  })
);

router.post(
  '/tickets/:id/baggage',
  wrap(async (req, res) => {
    const id = idParam(req);
    const back = safeBack(req.body.back);
    if (!id) return res.redirect(back);
    const tag = (req.body.tag || '').trim().toUpperCase();
    const weight = Number(req.body.weight);
    const type = req.body.type;
    if (!tag || !(weight > 0)) {
      setFlash(req, 'error', 'Enter a tag number and a weight greater than zero.');
      return res.redirect(back);
    }
    try {
      // Q16: stored procedure; trigger fn_baggage_validate requires a checked-in active ticket,
      // a staff handler, and calculates excess_fee above the fare class allowance (BR16, BR17)
      await db.query('CALL sp_add_baggage($1, $2, $3, $4, $5, NULL)', [id, req.session.user.id, tag, weight, type]);
      setFlash(req, 'success', `Bag ${tag} accepted.`);
    } catch (err) {
      setFlash(req, 'error', err.message);
    }
    res.redirect(back);
  })
);

router.post(
  '/baggage/:id/status',
  wrap(async (req, res) => {
    const id = idParam(req);
    const back = safeBack(req.body.back);
    if (!id) return res.redirect(back);
    try {
      // Q17: move a bag along its journey (checked_in, loaded, arrived, collected, lost)
      const result = await db.query(
        'UPDATE baggage SET status = $1, handled_by = $2 WHERE baggage_id = $3',
        [req.body.status, req.session.user.id, id]
      );
      if (result.rowCount === 1) setFlash(req, 'success', 'Bag status updated.');
      else setFlash(req, 'error', 'Bag not found.');
    } catch (err) {
      setFlash(req, 'error', err.message);
    }
    res.redirect(back);
  })
);

router.post(
  '/baggage/:id/delete',
  wrap(async (req, res) => {
    const id = idParam(req);
    const back = safeBack(req.body.back);
    if (!id) return res.redirect(back);
    try {
      // Q18: remove a bag that was tagged by mistake; only bags still at check-in can be removed
      const result = await db.query(
        `DELETE FROM baggage WHERE baggage_id = $1 AND status = 'checked_in'`,
        [id]
      );
      if (result.rowCount === 1) setFlash(req, 'success', 'Bag removed.');
      else setFlash(req, 'error', 'Only bags that are still at check-in can be removed.');
    } catch (err) {
      setFlash(req, 'error', err.message);
    }
    res.redirect(back);
  })
);

// Refund queue: pending requests to approve or reject, plus recent decisions
router.get(
  '/refunds',
  wrap(async (req, res) => {
    // Q20: pending refund requests (v_pending_refunds view) joined to booking for the link to it
    const { rows: pending } = await db.query(
      `SELECT pr.*, b.booking_id
         FROM v_pending_refunds pr
         JOIN booking b ON b.booking_reference = pr.booking_reference
        ORDER BY pr.requested_at`
    );

    // Q21: the 15 most recent decisions (processed by staff, by an admin, or automatic)
    const { rows: decided } = await db.query(
      `SELECT r.refund_id, r.refund_type, r.status, r.original_amount, r.cancellation_fee, r.refund_amount,
              r.rejection_reason, r.processed_at,
              p.first_name || ' ' || p.last_name AS passenger, f.flight_number,
              COALESCE(su.first_name || ' ' || su.last_name,
                       au.first_name || ' ' || au.last_name,
                       'Automatic') AS decided_by
         FROM refund r
         JOIN ticket t    ON t.ticket_id = r.ticket_id
         JOIN passenger p ON p.passenger_id = t.passenger_id
         JOIN flight f    ON f.flight_id = t.flight_id
         LEFT JOIN user_account su ON su.user_id = r.processed_by_staff
         LEFT JOIN user_account au ON au.user_id = r.processed_by_admin
        WHERE r.status <> 'requested'
        ORDER BY r.processed_at DESC NULLS LAST, r.refund_id DESC
        LIMIT 15`
    );
    res.render('staff/refunds', { pending, decided });
  })
);

router.post(
  '/refunds/:id/approve',
  wrap(async (req, res) => {
    const id = idParam(req);
    if (!id) return res.redirect('/staff/refunds');
    try {
      // Q22: stored procedure; marks the refund processed by this staff member. Triggers then
      // set the ticket to 'refunded', free its seat and recalculate the booking totals (BR15)
      await db.query('CALL sp_process_refund($1, $2, $3, $4)', [id, req.session.user.id, true, null]);
      setFlash(req, 'success', `Refund ${id} approved and processed.`);
    } catch (err) {
      setFlash(req, 'error', err.message);
    }
    res.redirect('/staff/refunds');
  })
);

router.post(
  '/refunds/:id/reject',
  wrap(async (req, res) => {
    const id = idParam(req);
    if (!id) return res.redirect('/staff/refunds');
    const reason = (req.body.reason || '').trim();
    if (!reason) {
      setFlash(req, 'error', 'A rejection reason is required.');
      return res.redirect('/staff/refunds');
    }
    try {
      // Q23: same procedure with approve = false; the CHECK constraint requires a rejection reason (BR15)
      await db.query('CALL sp_process_refund($1, $2, $3, $4)', [id, req.session.user.id, false, reason]);
      setFlash(req, 'success', `Refund ${id} rejected.`);
    } catch (err) {
      setFlash(req, 'error', err.message);
    }
    res.redirect('/staff/refunds');
  })
);

module.exports = router;
