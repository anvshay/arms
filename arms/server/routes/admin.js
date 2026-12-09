import express from 'express';
import bcrypt from 'bcrypt';
import { pool, q } from '../db.js';
import { verifyJWT, requireRole } from '../middleware/auth.js';
import { handleRouteError } from '../middleware/errors.js';
import { emailError, firstError, passwordError, usernameError } from '../middleware/validate.js';

const router = express.Router();
router.use(verifyJWT, requireRole('admin'));

// ---------- S17: Airports CRUD ----------
router.get('/airports', async (_req, res) => {
  try {
    const result = await q('SELECT * FROM airport ORDER BY city, iata_code');
    return res.json({ airports: result.rows });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.post('/airports', async (req, res) => {
  const { iataCode, icaoCode, name, city, country, timezone, numberOfTerminals } = req.body;
  try {
    const result = await q(
      `INSERT INTO airport (iata_code, icao_code, name, city, country, timezone, number_of_terminals)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [
        iataCode?.trim()?.toUpperCase(),
        icaoCode?.trim()?.toUpperCase() || null,
        name?.trim(),
        city?.trim(),
        country?.trim(),
        timezone?.trim(),
        Number(numberOfTerminals || 1),
      ]
    );
    return res.status(201).json({ airport: result.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.put('/airports/:id', async (req, res) => {
  const id = Number(req.params.id);
  const { iataCode, icaoCode, name, city, country, timezone, numberOfTerminals } = req.body;
  try {
    const result = await q(
      `UPDATE airport
          SET iata_code = $1, icao_code = $2, name = $3, city = $4,
              country = $5, timezone = $6, number_of_terminals = $7
        WHERE airport_id = $8 RETURNING *`,
      [
        iataCode?.trim()?.toUpperCase(),
        icaoCode?.trim()?.toUpperCase() || null,
        name?.trim(),
        city?.trim(),
        country?.trim(),
        timezone?.trim(),
        Number(numberOfTerminals || 1),
        id,
      ]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'Airport not found' });
    return res.json({ airport: result.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.delete('/airports/:id', async (req, res) => {
  try {
    const result = await q('DELETE FROM airport WHERE airport_id = $1 RETURNING airport_id', [Number(req.params.id)]);
    if (result.rowCount === 0) return res.status(404).json({ error: 'Airport not found' });
    return res.json({ deleted: true });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// ---------- S18: Aircraft types and aircraft ----------
router.get('/aircraft-types', async (_req, res) => {
  try {
    const result = await q('SELECT * FROM aircraft_type ORDER BY manufacturer, model');
    return res.json({ aircraftTypes: result.rows });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.post('/aircraft-types', async (req, res) => {
  const { manufacturer, model, economySeats, businessSeats, firstSeats, maxRangeKm, minCrewRequired } = req.body;
  try {
    // Do NOT insert total_seats; it is GENERATED ALWAYS AS ... STORED
    const result = await q(
      `INSERT INTO aircraft_type (manufacturer, model, economy_seats, business_seats, first_seats, max_range_km, min_crew_required)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [
        manufacturer?.trim(),
        model?.trim(),
        Number(economySeats),
        Number(businessSeats || 0),
        Number(firstSeats || 0),
        Number(maxRangeKm),
        Number(minCrewRequired),
      ]
    );
    return res.status(201).json({ aircraftType: result.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.put('/aircraft-types/:id', async (req, res) => {
  const id = Number(req.params.id);
  const { manufacturer, model, economySeats, businessSeats, firstSeats, maxRangeKm, minCrewRequired } = req.body;
  try {
    // Seat numbers depend on the layout (rows are laid out cabin by cabin), so the layout cannot
    // change while upcoming flights of this type have tickets.
    const current = await q(
      'SELECT economy_seats, business_seats, first_seats FROM aircraft_type WHERE type_id = $1',
      [id]
    );
    if (current.rowCount === 0) return res.status(404).json({ error: 'Aircraft type not found' });
    const cur = current.rows[0];
    const layoutChanged =
      Number(economySeats) !== cur.economy_seats ||
      Number(businessSeats || 0) !== cur.business_seats ||
      Number(firstSeats || 0) !== cur.first_seats;
    if (layoutChanged) {
      const inUse = await q(
        `SELECT COUNT(*)::int AS n
           FROM ticket t
           JOIN flight f   ON f.flight_id = t.flight_id
           JOIN aircraft a ON a.aircraft_id = f.aircraft_id
          WHERE a.type_id = $1
            AND t.ticket_status = 'active'
            AND f.status IN ('scheduled', 'delayed', 'boarding')`,
        [id]
      );
      if (inUse.rows[0].n > 0) {
        return res.status(409).json({
          error: `The seat layout cannot change: ${inUse.rows[0].n} active ticket(s) exist on upcoming flights of this aircraft type`,
        });
      }
    }
    const result = await q(
      `UPDATE aircraft_type
          SET manufacturer = $1, model = $2, economy_seats = $3, business_seats = $4,
              first_seats = $5, max_range_km = $6, min_crew_required = $7
        WHERE type_id = $8 RETURNING *`,
      [
        manufacturer?.trim(),
        model?.trim(),
        Number(economySeats),
        Number(businessSeats || 0),
        Number(firstSeats || 0),
        Number(maxRangeKm),
        Number(minCrewRequired),
        id,
      ]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'Aircraft type not found' });
    return res.json({ aircraftType: result.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.get('/aircraft', async (_req, res) => {
  try {
    const result = await q(
      `SELECT a.*, ty.manufacturer, ty.model, ty.total_seats, ty.min_crew_required
         FROM aircraft a
         JOIN aircraft_type ty ON ty.type_id = a.type_id
        ORDER BY a.aircraft_id`
    );
    return res.json({ aircraft: result.rows });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.post('/aircraft', async (req, res) => {
  const { registrationNumber, manufactureYear, status, lastMaintenanceDate, typeId } = req.body;
  try {
    const result = await q(
      `INSERT INTO aircraft (registration_number, manufacture_year, status, last_maintenance_date, type_id)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [
        registrationNumber?.trim()?.toUpperCase(),
        Number(manufactureYear),
        status || 'active',
        lastMaintenanceDate || null,
        Number(typeId),
      ]
    );
    return res.status(201).json({ aircraft: result.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.put('/aircraft/:id', async (req, res) => {
  const id = Number(req.params.id);
  const { registrationNumber, manufactureYear, status, lastMaintenanceDate, typeId } = req.body;
  try {
    const result = await q(
      `UPDATE aircraft
          SET registration_number = COALESCE($1, registration_number),
              manufacture_year    = COALESCE($2, manufacture_year),
              status              = COALESCE($3, status),
              last_maintenance_date = COALESCE($4, last_maintenance_date),
              type_id             = COALESCE($5, type_id)
        WHERE aircraft_id = $6 RETURNING *`,
      [
        registrationNumber?.trim()?.toUpperCase() || null,
        manufactureYear ? Number(manufactureYear) : null,
        status || null,
        lastMaintenanceDate || null,
        typeId ? Number(typeId) : null,
        id,
      ]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'Aircraft not found' });
    return res.json({ aircraft: result.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// ---------- S19: Flights ----------
router.get('/flights', async (_req, res) => {
  try {
    const result = await q(
      `SELECT f.*,
              ao.iata_code AS origin_code, ao.city AS origin_city, ao.timezone AS origin_timezone,
              ad.iata_code AS dest_code, ad.city AS dest_city, ad.timezone AS dest_timezone,
              a.registration_number, ty.manufacturer || ' ' || ty.model AS aircraft_model,
              ty.total_seats, ty.min_crew_required,
              COALESCE(cs.crew_assigned, 0)::INT AS crew_assigned,
              COALESCE(cs.shortfall, ty.min_crew_required)::INT AS shortfall
         FROM flight f
         JOIN airport ao ON ao.airport_id = f.origin_airport_id
         JOIN airport ad ON ad.airport_id = f.destination_airport_id
         JOIN aircraft a ON a.aircraft_id = f.aircraft_id
         JOIN aircraft_type ty ON ty.type_id = a.type_id
         LEFT JOIN v_crew_staffing cs ON cs.flight_id = f.flight_id
        ORDER BY f.scheduled_departure DESC`
    );
    return res.json({ flights: result.rows });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.post('/flights', async (req, res) => {
  const {
    flightNumber,
    originAirportId,
    destinationAirportId,
    aircraftId,
    scheduledDeparture,
    scheduledArrival,
    gate,
    terminal,
    overbookingPercent,
    baseFare,
  } = req.body;
  try {
    const result = await q(
      `INSERT INTO flight (
         flight_number, origin_airport_id, destination_airport_id, aircraft_id,
         created_by, scheduled_departure, scheduled_arrival, gate, terminal,
         overbooking_percent, base_fare
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING *`,
      [
        flightNumber?.trim()?.toUpperCase(),
        Number(originAirportId),
        Number(destinationAirportId),
        Number(aircraftId),
        req.user.userId,
        scheduledDeparture,
        scheduledArrival,
        gate?.trim() || null,
        terminal?.trim() || null,
        Number(overbookingPercent ?? 0),
        Number(baseFare ?? 0),
      ]
    );
    return res.status(201).json({ flight: result.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.put('/flights/:id', async (req, res) => {
  const id = Number(req.params.id);
  const {
    flightNumber,
    originAirportId,
    destinationAirportId,
    aircraftId,
    scheduledDeparture,
    scheduledArrival,
    gate,
    terminal,
    overbookingPercent,
    baseFare,
  } = req.body;
  try {
    // Only flights that have not started can be edited, and once tickets are sold the route and
    // aircraft are fixed (times, gate, terminal, fare and overbooking can still change).
    // Note: crew already assigned are not re-checked against the new times.
    const current = await q(
      `SELECT f.status, f.origin_airport_id, f.destination_airport_id, f.aircraft_id,
              (SELECT COUNT(*)::int FROM ticket t
                WHERE t.flight_id = f.flight_id AND t.ticket_status IN ('active', 'used')) AS tickets
         FROM flight f
        WHERE f.flight_id = $1`,
      [id]
    );
    if (current.rowCount === 0) return res.status(404).json({ error: 'Flight not found' });
    const cur = current.rows[0];
    if (!['scheduled', 'delayed'].includes(cur.status)) {
      return res.status(409).json({ error: `A ${cur.status} flight can no longer be edited` });
    }
    if (cur.tickets > 0) {
      const routeOrAircraftChanged =
        (originAirportId && Number(originAirportId) !== cur.origin_airport_id) ||
        (destinationAirportId && Number(destinationAirportId) !== cur.destination_airport_id) ||
        (aircraftId && Number(aircraftId) !== cur.aircraft_id);
      if (routeOrAircraftChanged) {
        return res.status(409).json({
          error: `${cur.tickets} ticket(s) are already sold, so the route and aircraft can no longer be changed`,
        });
      }
    }
    const result = await q(
      `UPDATE flight
          SET flight_number          = COALESCE($1, flight_number),
              origin_airport_id      = COALESCE($2, origin_airport_id),
              destination_airport_id = COALESCE($3, destination_airport_id),
              aircraft_id            = COALESCE($4, aircraft_id),
              scheduled_departure    = COALESCE($5, scheduled_departure),
              scheduled_arrival      = COALESCE($6, scheduled_arrival),
              gate                   = $7,
              terminal               = $8,
              overbooking_percent    = COALESCE($9, overbooking_percent),
              base_fare              = COALESCE($10, base_fare)
        WHERE flight_id = $11
        RETURNING *`,
      [
        flightNumber?.trim()?.toUpperCase() || null,
        originAirportId ? Number(originAirportId) : null,
        destinationAirportId ? Number(destinationAirportId) : null,
        aircraftId ? Number(aircraftId) : null,
        scheduledDeparture || null,
        scheduledArrival || null,
        gate?.trim() || null,
        terminal?.trim() || null,
        overbookingPercent !== undefined ? Number(overbookingPercent) : null,
        baseFare !== undefined ? Number(baseFare) : null,
        id,
      ]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'Flight not found' });
    return res.json({ flight: result.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.post('/flights/:id/cancel', async (req, res) => {
  const id = Number(req.params.id);
  try {
    await q('CALL sp_cancel_flight($1, NULL)', [id]);
    const updated = await q('SELECT * FROM flight WHERE flight_id = $1', [id]);
    return res.json({ flight: updated.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// ---------- S20: Crew assignment ----------
router.get('/flights/:id/crew', async (req, res) => {
  const flightId = Number(req.params.id);
  try {
    const flightRes = await q(
      `SELECT f.*, ty.min_crew_required
         FROM flight f
         JOIN aircraft a ON a.aircraft_id = f.aircraft_id
         JOIN aircraft_type ty ON ty.type_id = a.type_id
        WHERE f.flight_id = $1`,
      [flightId]
    );
    if (flightRes.rowCount === 0) return res.status(404).json({ error: 'Flight not found' });
    const flight = flightRes.rows[0];

    const assignedRes = await q(
      `SELECT fc.*, u.first_name, u.last_name, c.crew_role AS qualified_role,
              c.license_number, c.license_expiry, c.status AS crew_status
         FROM flight_crew fc
         JOIN crew c ON c.user_id = fc.crew_id
         JOIN user_account u ON u.user_id = c.user_id
        WHERE fc.flight_id = $1
        ORDER BY fc.assigned_at`,
      [flightId]
    );

    const allCrewRes = await q(
      `SELECT c.user_id AS crew_id, u.first_name, u.last_name, u.is_active,
              c.crew_role, c.license_number, c.license_expiry, c.status,
              ap.iata_code AS base_airport_code,
              (c.status = 'active' AND c.license_expiry >= $1::date) AS is_eligible
         FROM crew c
         JOIN user_account u ON u.user_id = c.user_id
         JOIN airport ap ON ap.airport_id = c.base_airport_id
        ORDER BY is_eligible DESC, u.first_name`,
      [flight.scheduled_arrival]
    );

    return res.json({
      flight,
      assigned: assignedRes.rows,
      allCrew: allCrewRes.rows,
    });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.post('/flights/:id/crew', async (req, res) => {
  const flightId = Number(req.params.id);
  const { crewId, dutyRole } = req.body;
  try {
    await q('CALL sp_assign_crew($1, $2, $3, $4)', [
      flightId,
      Number(crewId),
      dutyRole,
      req.user.userId,
    ]);
    return res.status(201).json({ assigned: true });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.delete('/flights/:id/crew/:crewId', async (req, res) => {
  try {
    const result = await q(
      'DELETE FROM flight_crew WHERE flight_id = $1 AND crew_id = $2 RETURNING crew_id',
      [Number(req.params.id), Number(req.params.crewId)]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'Crew assignment not found' });
    return res.json({ removed: true });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// ---------- S21: Maintenance log ----------
router.get('/maintenance', async (_req, res) => {
  try {
    const result = await q(
      `SELECT m.*, a.registration_number, ty.manufacturer || ' ' || ty.model AS aircraft_model
         FROM maintenance_record m
         JOIN aircraft a ON a.aircraft_id = m.aircraft_id
         JOIN aircraft_type ty ON ty.type_id = a.type_id
        ORDER BY m.start_date DESC, m.maintenance_id DESC`
    );
    return res.json({ records: result.rows });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.post('/maintenance', async (req, res) => {
  const { aircraftId, maintenanceType, startDate, endDate, description, performedBy, cost } = req.body;
  try {
    const result = await q(
      `INSERT INTO maintenance_record (aircraft_id, maintenance_type, start_date, end_date, description, performed_by, cost)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [
        Number(aircraftId),
        maintenanceType,
        startDate,
        endDate || null,
        description?.trim() || null,
        performedBy?.trim() || null,
        Number(cost ?? 0),
      ]
    );
    return res.status(201).json({ record: result.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.put('/maintenance/:id', async (req, res) => {
  const id = Number(req.params.id);
  const { aircraftId, maintenanceType, startDate, endDate, description, performedBy, cost } = req.body;
  try {
    const result = await q(
      `UPDATE maintenance_record
          SET aircraft_id = $1, maintenance_type = $2, start_date = $3, end_date = $4,
              description = $5, performed_by = $6, cost = $7
        WHERE maintenance_id = $8 RETURNING *`,
      [
        Number(aircraftId),
        maintenanceType,
        startDate,
        endDate || null,
        description?.trim() || null,
        performedBy?.trim() || null,
        Number(cost ?? 0),
        id,
      ]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'Maintenance record not found' });
    return res.json({ record: result.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// ---------- S22: Fare classes & refund policies ----------
router.get('/fare-classes', async (_req, res) => {
  try {
    const result = await q('SELECT * FROM fare_class ORDER BY base_price_multiplier ASC');
    return res.json({ fareClasses: result.rows });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.post('/fare-classes', async (req, res) => {
  const { name, baggageAllowanceKg, basePriceMultiplier, isRefundable, changeFee } = req.body;
  try {
    const result = await q(
      `INSERT INTO fare_class (name, baggage_allowance_kg, base_price_multiplier, is_refundable, change_fee)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [name?.trim(), Number(baggageAllowanceKg), Number(basePriceMultiplier), Boolean(isRefundable), Number(changeFee ?? 0)]
    );
    return res.status(201).json({ fareClass: result.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.put('/fare-classes/:id', async (req, res) => {
  const id = Number(req.params.id);
  const { name, baggageAllowanceKg, basePriceMultiplier, isRefundable, changeFee } = req.body;
  try {
    // The cabin of a fare class comes from its name (First*/Business*/else Economy), so a rename
    // that moves it to another cabin would strand seats already assigned to its tickets.
    const moved = await q(
      `SELECT 1 FROM fare_class fc
        WHERE fc.fare_class_id = $1
          AND fn_fare_cabin(fc.name) <> fn_fare_cabin($2)
          AND EXISTS (SELECT 1 FROM ticket t WHERE t.fare_class_id = fc.fare_class_id)`,
      [id, name?.trim() || '']
    );
    if (moved.rowCount > 0) {
      return res.status(409).json({ error: 'This fare class already has tickets, so it cannot be renamed into another cabin' });
    }
    const result = await q(
      `UPDATE fare_class
          SET name = $1, baggage_allowance_kg = $2, base_price_multiplier = $3,
              is_refundable = $4, change_fee = $5
        WHERE fare_class_id = $6 RETURNING *`,
      [name?.trim(), Number(baggageAllowanceKg), Number(basePriceMultiplier), Boolean(isRefundable), Number(changeFee ?? 0), id]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'Fare class not found' });
    return res.json({ fareClass: result.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.delete('/fare-classes/:id', async (req, res) => {
  try {
    const result = await q('DELETE FROM fare_class WHERE fare_class_id = $1 RETURNING fare_class_id', [Number(req.params.id)]);
    if (result.rowCount === 0) return res.status(404).json({ error: 'Fare class not found' });
    return res.json({ deleted: true });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.get('/refund-policies', async (_req, res) => {
  try {
    const result = await q(
      `SELECT rp.*, fc.name AS fare_class_name
         FROM refund_policy rp
         JOIN fare_class fc ON fc.fare_class_id = rp.fare_class_id
        ORDER BY fc.base_price_multiplier, rp.min_hours_before_departure DESC`
    );
    return res.json({ policies: result.rows });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.post('/refund-policies', async (req, res) => {
  const { fareClassId, minHoursBeforeDeparture, refundPercentage, flatFee } = req.body;
  try {
    const result = await q(
      `INSERT INTO refund_policy (fare_class_id, min_hours_before_departure, refund_percentage, flat_fee)
       VALUES ($1,$2,$3,$4) RETURNING *`,
      [Number(fareClassId), Number(minHoursBeforeDeparture), Number(refundPercentage), Number(flatFee ?? 0)]
    );
    return res.status(201).json({ policy: result.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.put('/refund-policies/:id', async (req, res) => {
  const id = Number(req.params.id);
  const { fareClassId, minHoursBeforeDeparture, refundPercentage, flatFee } = req.body;
  try {
    const result = await q(
      `UPDATE refund_policy
          SET fare_class_id = $1, min_hours_before_departure = $2,
              refund_percentage = $3, flat_fee = $4
        WHERE policy_id = $5 RETURNING *`,
      [Number(fareClassId), Number(minHoursBeforeDeparture), Number(refundPercentage), Number(flatFee ?? 0), id]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'Refund policy not found' });
    return res.json({ policy: result.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.delete('/refund-policies/:id', async (req, res) => {
  try {
    const result = await q('DELETE FROM refund_policy WHERE policy_id = $1 RETURNING policy_id', [Number(req.params.id)]);
    if (result.rowCount === 0) return res.status(404).json({ error: 'Refund policy not found' });
    return res.json({ deleted: true });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// ---------- S23: Users ----------
router.get('/users', async (_req, res) => {
  try {
    const result = await q(
      `SELECT u.user_id, u.username, u.first_name, u.last_name, u.email, u.phone,
              u.user_role, u.is_active, u.created_at, u.last_login,
              s.employee_number AS staff_emp_no, s.position, ap_s.iata_code AS staff_airport,
              c.crew_role, c.license_number, c.license_expiry, c.status AS crew_status, ap_c.iata_code AS crew_base,
              a.employee_number AS admin_emp_no, a.department, a.access_level
         FROM user_account u
         LEFT JOIN staff s ON s.user_id = u.user_id
         LEFT JOIN airport ap_s ON ap_s.airport_id = s.airport_id
         LEFT JOIN crew c ON c.user_id = u.user_id
         LEFT JOIN airport ap_c ON ap_c.airport_id = c.base_airport_id
         LEFT JOIN admin a ON a.user_id = u.user_id
        ORDER BY u.user_id`
    );
    return res.json({ users: result.rows });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.post('/users', async (req, res) => {
  const {
    role, username, password, firstName, lastName, email, phone,
    employeeNumber, position, airportId,
    crewRole, licenseNumber, licenseExpiry, baseAirportId,
    department, accessLevel,
  } = req.body;

  if (!['staff', 'crew', 'admin'].includes(role)) {
    return res.status(400).json({ error: 'Role must be staff, crew, or admin' });
  }
  // No default password: the admin must choose one that meets the same rules as registration.
  const invalid = firstError(usernameError(username), passwordError(password), emailError(email));
  if (invalid) return res.status(400).json({ error: invalid });
  const client = await pool.connect();
  try {
    const hash = await bcrypt.hash(password, 10);
    await client.query('BEGIN');
    let r;
    if (role === 'staff') {
      r = await client.query(
        'CALL sp_create_staff_user($1,$2,$3,$4,$5,$6,$7,$8,$9,NULL)',
        [username?.trim(), hash, firstName?.trim(), lastName?.trim(), email?.trim(), phone || null, employeeNumber?.trim(), position?.trim(), Number(airportId)]
      );
    } else if (role === 'crew') {
      r = await client.query(
        'CALL sp_create_crew_user($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NULL)',
        [username?.trim(), hash, firstName?.trim(), lastName?.trim(), email?.trim(), phone || null, crewRole, licenseNumber?.trim(), licenseExpiry, Number(baseAirportId)]
      );
    } else {
      r = await client.query(
        'CALL sp_create_admin_user($1,$2,$3,$4,$5,$6,$7,$8,$9,NULL)',
        [username?.trim(), hash, firstName?.trim(), lastName?.trim(), email?.trim(), phone || null, employeeNumber?.trim(), department?.trim() || null, Number(accessLevel || 1)]
      );
    }
    await client.query('COMMIT');
    return res.status(201).json({ userId: r.rows[0].p_user_id });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return handleRouteError(res, err);
  } finally {
    client.release();
  }
});

router.put('/users/:id/toggle-active', async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.userId) {
    return res.status(400).json({ error: 'You cannot deactivate your own active admin account' });
  }
  try {
    const result = await q(
      'UPDATE user_account SET is_active = NOT is_active WHERE user_id = $1 RETURNING user_id, is_active',
      [id]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'User not found' });
    return res.json({ user: result.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// ---------- S24: Refund oversight ----------
router.get('/refunds', async (_req, res) => {
  try {
    const result = await q(
      `SELECT r.*, t.ticket_id, t.fare_amount, b.booking_reference,
              p.first_name || ' ' || p.last_name AS passenger_name,
              f.flight_number, f.scheduled_departure,
              us.first_name || ' ' || us.last_name AS staff_processor,
              ua.first_name || ' ' || ua.last_name AS admin_processor
         FROM refund r
         JOIN ticket t ON t.ticket_id = r.ticket_id
         JOIN booking b ON b.booking_id = t.booking_id
         JOIN passenger p ON p.passenger_id = t.passenger_id
         JOIN flight f ON f.flight_id = t.flight_id
         LEFT JOIN user_account us ON us.user_id = r.processed_by_staff
         LEFT JOIN user_account ua ON ua.user_id = r.processed_by_admin
        ORDER BY r.requested_at DESC`
    );
    return res.json({ refunds: result.rows });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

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

export default router;
