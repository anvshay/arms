import express from 'express';
import { q } from '../db.js';
import { handleRouteError } from '../middleware/errors.js';

const router = express.Router();

// S1: Airports dropdown
router.get('/airports', async (_req, res) => {
  try {
    const result = await q(
      'SELECT airport_id, iata_code, icao_code, name, city, country, timezone, number_of_terminals FROM airport ORDER BY city, iata_code'
    );
    return res.json({ airports: result.rows });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S4: Fare classes + refund policy tiers
router.get('/fare-classes', async (_req, res) => {
  try {
    const result = await q(
      `SELECT fc.*,
              COALESCE(
                json_agg(rp ORDER BY rp.min_hours_before_departure DESC)
                FILTER (WHERE rp.policy_id IS NOT NULL),
                '[]'::json
              ) AS refund_policies
         FROM fare_class fc
         LEFT JOIN refund_policy rp ON rp.fare_class_id = fc.fare_class_id
        GROUP BY fc.fare_class_id
        ORDER BY fc.base_price_multiplier ASC`
    );
    return res.json({ fareClasses: result.rows });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S1: Flight search (uses fn_search_flights when from/to/date provided, plus browse mode)
router.get('/flights/search', async (req, res) => {
  const { from, to, date } = req.query;
  try {
    if (from && to && date) {
      const result = await q(
        `SELECT s.flight_id, s.flight_number, s.scheduled_departure, s.scheduled_arrival,
                s.base_fare, s.seats_available, f.status, f.gate, f.terminal, f.overbooking_percent,
                ao.iata_code AS origin_code, ao.city AS origin_city, ao.name AS origin_name, ao.timezone AS origin_timezone,
                ad.iata_code AS dest_code, ad.city AS dest_city, ad.name AS dest_name, ad.timezone AS dest_timezone,
                ty.manufacturer || ' ' || ty.model AS aircraft_model, ty.total_seats
           FROM fn_search_flights($1, $2, $3::date) s
           JOIN flight f ON f.flight_id = s.flight_id
           JOIN airport ao ON ao.airport_id = f.origin_airport_id
           JOIN airport ad ON ad.airport_id = f.destination_airport_id
           JOIN aircraft a ON a.aircraft_id = f.aircraft_id
           JOIN aircraft_type ty ON ty.type_id = a.type_id
          ORDER BY s.scheduled_departure`,
        [from.toUpperCase(), to.toUpperCase(), date]
      );
      return res.json({ flights: result.rows });
    }

    // Browse open flights when date or route is omitted
    const conditions = ["f.status IN ('scheduled','delayed')", 'f.scheduled_departure > now()'];
    const params = [];
    if (from) {
      params.push(from.toUpperCase());
      conditions.push(`ao.iata_code = $${params.length}`);
    }
    if (to) {
      params.push(to.toUpperCase());
      conditions.push(`ad.iata_code = $${params.length}`);
    }
    if (date) {
      params.push(date);
      conditions.push(`f.scheduled_departure::date = $${params.length}::date`);
    }

    const result = await q(
      `SELECT f.flight_id, f.flight_number, f.scheduled_departure, f.scheduled_arrival,
              f.base_fare, f.status, f.gate, f.terminal, f.overbooking_percent,
              (ty.total_seats - COUNT(t.ticket_id) FILTER (WHERE t.ticket_status IN ('active','used')))::INT AS seats_available,
              ao.iata_code AS origin_code, ao.city AS origin_city, ao.name AS origin_name, ao.timezone AS origin_timezone,
              ad.iata_code AS dest_code, ad.city AS dest_city, ad.name AS dest_name, ad.timezone AS dest_timezone,
              ty.manufacturer || ' ' || ty.model AS aircraft_model, ty.total_seats
         FROM flight f
         JOIN airport ao ON ao.airport_id = f.origin_airport_id
         JOIN airport ad ON ad.airport_id = f.destination_airport_id
         JOIN aircraft a ON a.aircraft_id = f.aircraft_id
         JOIN aircraft_type ty ON ty.type_id = a.type_id
         LEFT JOIN ticket t ON t.flight_id = f.flight_id
        WHERE ${conditions.join(' AND ')}
        GROUP BY f.flight_id, ao.airport_id, ad.airport_id, ty.type_id
        ORDER BY f.scheduled_departure
        LIMIT 50`,
      params
    );
    return res.json({ flights: result.rows });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S11 / Seat map helper: cabin layout + taken seats from fn_available_seats
router.get('/flights/:id/seats', async (req, res) => {
  const flightId = Number(req.params.id);
  try {
    const flightRes = await q(
      `SELECT f.flight_id, f.flight_number, ty.manufacturer, ty.model,
              ty.first_seats, ty.business_seats, ty.economy_seats, ty.total_seats
         FROM flight f
         JOIN aircraft a ON a.aircraft_id = f.aircraft_id
         JOIN aircraft_type ty ON ty.type_id = a.type_id
        WHERE f.flight_id = $1`,
      [flightId]
    );
    if (flightRes.rowCount === 0) {
      return res.status(404).json({ error: 'Flight not found' });
    }
    const takenRes = await q('SELECT seat_number FROM fn_available_seats($1)', [flightId]);
    return res.json({
      aircraft: flightRes.rows[0],
      takenSeats: takenRes.rows.map((r) => r.seat_number),
    });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

export default router;
