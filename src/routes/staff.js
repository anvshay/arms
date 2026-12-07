const express = require('express');
const db = require('../db');
const { wrap } = require('../util');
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

module.exports = router;
