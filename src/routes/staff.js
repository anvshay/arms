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
    res.render('staff/dashboard', { flights });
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

module.exports = router;
