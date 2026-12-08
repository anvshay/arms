import express from 'express';
import { q } from '../db.js';
import { verifyJWT, requireRole } from '../middleware/auth.js';
import { handleRouteError } from '../middleware/errors.js';

const router = express.Router();
router.use(verifyJWT, requireRole('crew', 'admin'));

// S15: Crew roster for the signed-in crew member
router.get('/roster', async (req, res) => {
  try {
    const crewRes = await q(
      `SELECT u.user_id, u.first_name, u.last_name, u.email,
              c.crew_role, c.license_number, c.license_expiry, c.status, c.hire_date,
              ap.iata_code AS base_airport_code, ap.city AS base_airport_city
         FROM crew c
         JOIN user_account u ON u.user_id = c.user_id
         JOIN airport ap ON ap.airport_id = c.base_airport_id
        WHERE c.user_id = $1`,
      [req.user.userId]
    );

    const flightsRes = await q(
      `SELECT f.*, fc.duty_role, fc.report_time, fc.assigned_at,
              ao.iata_code AS origin_code, ao.city AS origin_city, ao.timezone AS origin_timezone,
              ad.iata_code AS dest_code, ad.city AS dest_city, ad.timezone AS dest_timezone,
              a.registration_number, ty.manufacturer || ' ' || ty.model AS aircraft_model
         FROM flight_crew fc
         JOIN flight f USING (flight_id)
         JOIN airport ao ON ao.airport_id = f.origin_airport_id
         JOIN airport ad ON ad.airport_id = f.destination_airport_id
         JOIN aircraft a ON a.aircraft_id = f.aircraft_id
         JOIN aircraft_type ty ON ty.type_id = a.type_id
        WHERE fc.crew_id = $1
        ORDER BY f.scheduled_departure ASC`,
      [req.user.userId]
    );

    return res.json({
      profile: crewRes.rows[0] || null,
      assignments: flightsRes.rows,
    });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

export default router;
