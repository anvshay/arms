/**
 * Verification of the fixes made after the first review: seat rules, booking lookup by passport,
 * edit screens (update routes), input rules and the PKR-only decision.
 * It complements test-checklist.js, which covers the 16 scenarios of the application plan.
 *
 * Usage: node test-fixes.js   (API running on PORT or BASE_URL, against a freshly seeded database)
 */
import assert from 'node:assert/strict';
import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const BASE = process.env.BASE_URL || `http://localhost:${process.env.PORT || 5000}/api`;
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

async function req(path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function login(username, password = 'Password123!') {
  const r = await req('/auth/login', { method: 'POST', body: { username, password } });
  assert.equal(r.status, 200, `Login failed for ${username}: ${JSON.stringify(r.data)}`);
  return r.data.token;
}

// A paid, active, not-yet-checked-in ticket on a flight that is open for check-in.
async function pickCheckInTicket(cabin) {
  const r = await pool.query(
    `SELECT t.ticket_id, t.flight_id, a.type_id, fn_fare_cabin(fc.name) AS cabin
       FROM ticket t
       JOIN booking b     ON b.booking_id = t.booking_id
       JOIN fare_class fc ON fc.fare_class_id = t.fare_class_id
       JOIN flight f      ON f.flight_id = t.flight_id
       JOIN aircraft a    ON a.aircraft_id = f.aircraft_id
      WHERE b.status = 'fully_paid' AND t.ticket_status = 'active'
        AND t.check_in_status = 'not_checked_in'
        AND f.status IN ('scheduled', 'delayed', 'boarding')
        AND fn_fare_cabin(fc.name) = $1
      ORDER BY t.ticket_id DESC LIMIT 1`,
    [cabin]
  );
  assert.ok(r.rowCount > 0, `No paid, not-checked-in ${cabin} ticket found in the seed data`);
  return r.rows[0];
}

// Every seat that exists on an aircraft type, with its cabin (rows 1-60 x A-F).
async function seatsOf(typeId) {
  const r = await pool.query(
    `SELECT r::text || l AS seat, fn_seat_cabin($1, r::text || l) AS cabin
       FROM generate_series(1, 60) r, unnest(ARRAY['A','B','C','D','E','F']) l
      WHERE fn_seat_cabin($1, r::text || l) IS NOT NULL
      ORDER BY r, l`,
    [typeId]
  );
  return r.rows;
}

async function takenSeats(flightId) {
  const r = await pool.query('SELECT seat_number FROM fn_available_seats($1)', [flightId]);
  return new Set(r.rows.map((x) => x.seat_number));
}

async function run() {
  const results = [];
  const check = async (name, rule, fn) => {
    await fn();
    results.push({ name, rule });
    console.log(`[PASS] (${rule}) ${name}`);
  };

  const staffToken = await login('hasnain');

  // ---------------------------------------------------------------- Seat rules
  await check('Seat layout: seats exist only where the aircraft has them (partial last row)', 'Seat map', async () => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // 8 business seats = rows 1 (6 seats) and 2 (2 seats); 70 economy seats = rows 3-14, row 14 has 4 seats
      const t = await client.query(
        `INSERT INTO aircraft_type (manufacturer, model, economy_seats, business_seats, first_seats, max_range_km, min_crew_required)
         VALUES ('Test', 'T-70', 70, 8, 0, 1000, 2) RETURNING type_id`
      );
      const typeId = t.rows[0].type_id;
      const cabin = async (seat) => (await client.query('SELECT fn_seat_cabin($1, $2) AS c', [typeId, seat])).rows[0].c;
      assert.equal(await cabin('1F'), 'business');
      assert.equal(await cabin('2B'), 'business');
      assert.equal(await cabin('2C'), null);
      assert.equal(await cabin('3A'), 'economy');
      assert.equal(await cabin('14D'), 'economy');
      assert.equal(await cabin('14E'), null);
      assert.equal(await cabin('15A'), null);
      assert.equal(await cabin('0A'), null);
      const total = await client.query(
        `SELECT COUNT(*)::int AS n
           FROM generate_series(1, 40) r, unnest(ARRAY['A','B','C','D','E','F']) l
          WHERE fn_seat_cabin($1, r::text || l) IS NOT NULL`,
        [typeId]
      );
      assert.equal(total.rows[0].n, 78, 'No seats may be lost or invented (8 + 70)');
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  await check('Seat in the wrong cabin or one that does not exist -> Rejected at check-in', 'Seat map', async () => {
    const tk = await pickCheckInTicket('economy');
    const seats = await seatsOf(tk.type_id);
    const wrong = seats.find((s) => s.cabin !== 'economy');
    assert.ok(wrong, 'Aircraft has no non-economy seat to test with');

    const r1 = await req('/staff/checkin', { method: 'POST', token: staffToken, body: { ticketId: tk.ticket_id, seatNumber: wrong.seat } });
    assert.equal(r1.status, 400, JSON.stringify(r1.data));
    assert.match(r1.data.error, /cabin/i);

    const r2 = await req('/staff/checkin', { method: 'POST', token: staffToken, body: { ticketId: tk.ticket_id, seatNumber: '99A' } });
    assert.equal(r2.status, 400, JSON.stringify(r2.data));
    assert.match(r2.data.error, /does not exist/i);

    // the database enforces it too, not only the API
    let code = null;
    try {
      await pool.query('UPDATE ticket SET seat_number = $1 WHERE ticket_id = $2', [wrong.seat, tk.ticket_id]);
    } catch (e) {
      code = e.code;
    }
    assert.equal(code, 'P0001');
  });

  await check('Economy ticket in an economy seat -> Accepted', 'Seat map', async () => {
    const tk = await pickCheckInTicket('economy');
    const taken = await takenSeats(tk.flight_id);
    const seat = (await seatsOf(tk.type_id)).find((s) => s.cabin === 'economy' && !taken.has(s.seat));
    assert.ok(seat, 'No free economy seat');
    const r = await req('/staff/checkin', { method: 'POST', token: staffToken, body: { ticketId: tk.ticket_id, seatNumber: seat.seat } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.ticket.seat_number, seat.seat);
  });

  await check('Seat map code (browser) and fn_seat_cabin (database) agree on every seat', 'Seat map', async () => {
    const { buildCabins, seatCabin } = await import('../client/src/utils/seatLayout.js');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // odd layouts on top of the seeded types: partial rows in every cabin
      await client.query(
        `INSERT INTO aircraft_type (manufacturer, model, economy_seats, business_seats, first_seats, max_range_km, min_crew_required)
         VALUES ('Test', 'Odd-1', 70, 8, 0, 1000, 2), ('Test', 'Odd-2', 100, 10, 7, 1000, 2), ('Test', 'Odd-3', 1, 1, 1, 1000, 1)`
      );
      const types = (await client.query('SELECT * FROM aircraft_type ORDER BY type_id')).rows;
      assert.ok(types.length >= 6);
      let compared = 0;
      for (const ty of types) {
        const cabins = buildCabins(ty);
        const dbSeats = await client.query(
          `SELECT r::text || l AS seat, fn_seat_cabin($1, r::text || l) AS cabin
             FROM generate_series(0, 60) r, unnest(ARRAY['A','B','C','D','E','F']) l`,
          [ty.type_id]
        );
        for (const s of dbSeats.rows) {
          assert.equal(seatCabin(cabins, s.seat), s.cabin, `${ty.model} seat ${s.seat}`);
          compared += 1;
        }
        const existing = dbSeats.rows.filter((s) => s.cabin).length;
        assert.equal(existing, ty.total_seats, `${ty.model}: seats drawn must equal total_seats`);
      }
      assert.ok(compared > 1000);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  await check('Ticket seat context returns the flight and the cabin of the fare class', 'Seat map', async () => {
    const tk = await pickCheckInTicket('economy');
    const r = await req(`/staff/tickets/${tk.ticket_id}/seat-context`, { token: staffToken });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.ticket.cabin, 'economy');
    assert.equal(r.data.ticket.flight_id, tk.flight_id);
    const missing = await req('/staff/tickets/99999999/seat-context', { token: staffToken });
    assert.equal(missing.status, 404);
    const anon = await req(`/staff/tickets/${tk.ticket_id}/seat-context`);
    assert.equal(anon.status, 401);
  });

  await check('Booking lookup by passport returns every booking of that passenger', 'S10', async () => {
    const many = await pool.query(
      `SELECT p.passport_number, COUNT(DISTINCT t.booking_id)::int AS n
         FROM passenger p JOIN ticket t ON t.passenger_id = p.passenger_id
        GROUP BY p.passport_number HAVING COUNT(DISTINCT t.booking_id) >= 2
        ORDER BY n DESC LIMIT 1`
    );
    assert.ok(many.rowCount > 0, 'Seed has no passenger with two bookings');
    const { passport_number: passport, n } = many.rows[0];

    const all = await req(`/staff/booking/${passport}`, { token: staffToken });
    assert.equal(all.status, 200, JSON.stringify(all.data));
    assert.equal(all.data.matches.length, n);
    assert.equal(all.data.booking.booking_id, all.data.matches[0].booking_id, 'Default is the most recent booking');

    const other = all.data.matches[1];
    const picked = await req(`/staff/booking/${passport}?bookingId=${other.booking_id}`, { token: staffToken });
    assert.equal(picked.status, 200);
    assert.equal(picked.data.booking.booking_id, other.booking_id);
    assert.ok(picked.data.tickets.length > 0);
    assert.ok(picked.data.tickets.every((t) => t.booking_id === other.booking_id), 'Tickets must belong to the picked booking');

    // a booking id that is not one of the matches must not leak another booking
    const foreign = await pool.query(
      'SELECT booking_id FROM booking WHERE booking_id <> ALL($1::int[]) LIMIT 1',
      [all.data.matches.map((m) => m.booking_id)]
    );
    const leak = await req(`/staff/booking/${passport}?bookingId=${foreign.rows[0].booking_id}`, { token: staffToken });
    assert.equal(leak.data.booking.booking_id, all.data.matches[0].booking_id);

    // searching by booking reference still finds exactly that booking
    const byRef = await req(`/staff/booking/${other.booking_reference.toLowerCase()}`, { token: staffToken });
    assert.equal(byRef.status, 200);
    assert.equal(byRef.data.matches.length, 1);
    assert.equal(byRef.data.booking.booking_id, other.booking_id);

    const none = await req('/staff/booking/NOSUCHREF', { token: staffToken });
    assert.equal(none.status, 404);
  });

  await check('flight and aircraft-type edit guards', 'Edit screens (S18/S19)', async () => {
    const admin = await login('nabiha');
    const fl = async (cond) =>
      (await pool.query(
        `SELECT f.* FROM flight f WHERE ${cond} ORDER BY f.flight_id LIMIT 1`
      )).rows[0];
    const body = (f, over = {}) => ({
      flightNumber: f.flight_number,
      originAirportId: f.origin_airport_id,
      destinationAirportId: f.destination_airport_id,
      aircraftId: f.aircraft_id,
      scheduledDeparture: new Date(f.scheduled_departure).toISOString(),
      scheduledArrival: new Date(f.scheduled_arrival).toISOString(),
      gate: f.gate,
      terminal: f.terminal,
      overbookingPercent: Number(f.overbooking_percent),
      baseFare: Number(f.base_fare),
      ...over,
    });

    // a flight that is no longer open cannot be edited
    const done = await fl("f.status IN ('arrived','cancelled','departed')");
    if (done) {
      const r = await req(`/admin/flights/${done.flight_id}`, { method: 'PUT', token: admin, body: body(done, { gate: 'Z9' }) });
      assert.equal(r.status, 409, JSON.stringify(r.data));
    }

    // tickets sold: route and aircraft locked, gate still editable
    const sold = await fl(
      `f.status IN ('scheduled','delayed') AND EXISTS (SELECT 1 FROM ticket t WHERE t.flight_id = f.flight_id)`
    );
    assert.ok(sold, 'Seed has no open flight with tickets');
    const other = await pool.query(
      'SELECT aircraft_id FROM aircraft WHERE aircraft_id <> $1 AND status = $2 LIMIT 1',
      [sold.aircraft_id, 'active']
    );
    const locked = await req(`/admin/flights/${sold.flight_id}`, {
      method: 'PUT', token: admin, body: body(sold, { aircraftId: other.rows[0].aircraft_id }),
    });
    assert.equal(locked.status, 409, JSON.stringify(locked.data));
    const gate = await req(`/admin/flights/${sold.flight_id}`, { method: 'PUT', token: admin, body: body(sold, { gate: 'G7' }) });
    assert.equal(gate.status, 200, JSON.stringify(gate.data));
    const check1 = await pool.query('SELECT gate, aircraft_id FROM flight WHERE flight_id = $1', [sold.flight_id]);
    assert.equal(check1.rows[0].gate, 'G7');
    assert.equal(check1.rows[0].aircraft_id, sold.aircraft_id);

    // aircraft type: layout change blocked while upcoming flights have active tickets, other fields allowed
    const used = await pool.query(
      `SELECT DISTINCT ty.* FROM aircraft_type ty
         JOIN aircraft a ON a.type_id = ty.type_id
         JOIN flight f ON f.aircraft_id = a.aircraft_id AND f.status IN ('scheduled','delayed','boarding')
         JOIN ticket t ON t.flight_id = f.flight_id AND t.ticket_status = 'active'
        LIMIT 1`
    );
    assert.ok(used.rowCount > 0, 'Seed has no aircraft type with upcoming tickets');
    const ty = used.rows[0];
    const tb = (over = {}) => ({
      manufacturer: ty.manufacturer, model: ty.model, economySeats: ty.economy_seats,
      businessSeats: ty.business_seats, firstSeats: ty.first_seats,
      maxRangeKm: ty.max_range_km, minCrewRequired: ty.min_crew_required, ...over,
    });
    const blocked = await req(`/admin/aircraft-types/${ty.type_id}`, {
      method: 'PUT', token: admin, body: tb({ economySeats: ty.economy_seats + 6 }),
    });
    assert.equal(blocked.status, 409, JSON.stringify(blocked.data));
    const okRange = await req(`/admin/aircraft-types/${ty.type_id}`, {
      method: 'PUT', token: admin, body: tb({ maxRangeKm: ty.max_range_km + 100 }),
    });
    assert.equal(okRange.status, 200, JSON.stringify(okRange.data));

    // a fresh type has no tickets, so its layout is free to change
    const created = await req('/admin/aircraft-types', {
      method: 'POST', token: admin,
      body: { manufacturer: 'Test', model: 'EditMe', economySeats: 30, businessSeats: 6, firstSeats: 0, maxRangeKm: 1000, minCrewRequired: 2 },
    });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    const newId = created.data.aircraftType?.type_id ?? created.data.type_id;
    const edit = await req(`/admin/aircraft-types/${newId}`, {
      method: 'PUT', token: admin,
      body: { manufacturer: 'Test', model: 'EditMe', economySeats: 36, businessSeats: 6, firstSeats: 0, maxRangeKm: 1000, minCrewRequired: 2 },
    });
    assert.equal(edit.status, 200, JSON.stringify(edit.data));
    const total = await pool.query('SELECT total_seats FROM aircraft_type WHERE type_id = $1', [newId]);
    assert.equal(total.rows[0].total_seats, 42);
    const missing = await req('/admin/aircraft-types/999999', { method: 'PUT', token: admin, body: tb() });
    assert.equal(missing.status, 404);
  });

  await check('maintenance, fare class and refund policy edits', 'Edit screens (S21/S22)', async () => {
    const admin = await login('nabiha');
    const ac = await pool.query("SELECT aircraft_id FROM aircraft WHERE status = 'active' ORDER BY aircraft_id DESC LIMIT 1");
    const created = await req('/admin/maintenance', {
      method: 'POST', token: admin,
      body: { aircraftId: ac.rows[0].aircraft_id, maintenanceType: 'routine', startDate: '2031-01-10', endDate: '2031-01-12', description: 'first', performedBy: 'Hangar', cost: 1000 },
    });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    const mid = created.data.record.maintenance_id;
    const m = await req(`/admin/maintenance/${mid}`, {
      method: 'PUT', token: admin,
      body: { aircraftId: ac.rows[0].aircraft_id, maintenanceType: 'repair', startDate: '2031-01-10', endDate: '2031-01-15', description: 'second', performedBy: 'Hangar', cost: 2500 },
    });
    assert.equal(m.status, 200, JSON.stringify(m.data));
    const row = (await pool.query('SELECT maintenance_type, cost FROM maintenance_record WHERE maintenance_id = $1', [mid])).rows[0];
    assert.equal(row.maintenance_type, 'repair');
    assert.equal(Number(row.cost), 2500);
    const list = await req('/admin/maintenance', { token: admin });
    assert.ok(list.data.records.every((r) => r.aircraft_id !== undefined), 'List rows must carry aircraft_id for the edit form');

    // fare class: edit fields, but no rename into another cabin once tickets use it
    const fcs = await req('/admin/fare-classes', { token: admin });
    const eco = fcs.data.fareClasses.find((f) => f.name === 'Economy Flex');
    const fcBody = (f, over = {}) => ({
      name: f.name, baggageAllowanceKg: Number(f.baggage_allowance_kg),
      basePriceMultiplier: Number(f.base_price_multiplier), isRefundable: f.is_refundable,
      changeFee: Number(f.change_fee), ...over,
    });
    const upd = await req(`/admin/fare-classes/${eco.fare_class_id}`, {
      method: 'PUT', token: admin, body: fcBody(eco, { changeFee: Number(eco.change_fee) + 100 }),
    });
    assert.equal(upd.status, 200, JSON.stringify(upd.data));
    const hasTickets = await pool.query('SELECT 1 FROM ticket WHERE fare_class_id = $1 LIMIT 1', [eco.fare_class_id]);
    if (hasTickets.rowCount > 0) {
      const rename = await req(`/admin/fare-classes/${eco.fare_class_id}`, {
        method: 'PUT', token: admin, body: fcBody(eco, { name: 'Business Flex' }),
      });
      assert.equal(rename.status, 409, JSON.stringify(rename.data));
    }

    // refund policy tier
    const pols = await req('/admin/refund-policies', { token: admin });
    const p = pols.data.policies[0];
    const pu = await req(`/admin/refund-policies/${p.policy_id}`, {
      method: 'PUT', token: admin,
      body: { fareClassId: p.fare_class_id, minHoursBeforeDeparture: Number(p.min_hours_before_departure), refundPercentage: 55, flatFee: Number(p.flat_fee) },
    });
    assert.equal(pu.status, 200, JSON.stringify(pu.data));
    const pr = (await pool.query('SELECT refund_percentage FROM refund_policy WHERE policy_id = $1', [p.policy_id])).rows[0];
    assert.equal(Number(pr.refund_percentage), 55);
  });

  await check('input rules for passwords, usernames and emails', 'Input validation', async () => {
    const reg = (over) => req('/auth/register', {
      method: 'POST',
      body: { username: 'rule_user', password: 'Valid1234', firstName: 'A', lastName: 'B', email: 'rule_user@example.com', ...over },
    });
    for (const [label, over] of [
      ['short password', { password: 'abc123' }],
      ['letters only', { password: 'abcdefghij' }],
      ['digits only', { password: '1234567890' }],
      ['over 72 bytes', { password: 'a1'.repeat(40) }],
      ['bad username', { username: 'no spaces!' }],
      ['bad email', { email: 'not-an-email' }],
    ]) {
      const r = await reg(over);
      assert.equal(r.status, 400, `${label} should be rejected: ${JSON.stringify(r.data)}`);
    }
    const ok = await reg({});
    assert.equal(ok.status, 201, JSON.stringify(ok.data));

    // admin-created accounts: no silent default password
    const admin = await login('nabiha');
    const ap = await pool.query('SELECT airport_id FROM airport LIMIT 1');
    const staff = (over) => req('/admin/users', {
      method: 'POST', token: admin,
      body: {
        role: 'staff', username: 'rule_staff', password: 'Staff12345', firstName: 'S', lastName: 'T',
        email: 'rule_staff@example.com', employeeNumber: 'EMP-RULE', position: 'Agent', airportId: ap.rows[0].airport_id, ...over,
      },
    });
    const noPw = await staff({ password: undefined });
    assert.equal(noPw.status, 400, JSON.stringify(noPw.data));
    const weak = await staff({ password: 'short1' });
    assert.equal(weak.status, 400, JSON.stringify(weak.data));
    const good = await staff({});
    assert.equal(good.status, 201, JSON.stringify(good.data));
    const t = await req('/auth/login', { method: 'POST', body: { username: 'rule_staff', password: 'Staff12345' } });
    assert.equal(t.status, 200, 'The created account logs in with the chosen password');
    const old = await req('/auth/login', { method: 'POST', body: { username: 'rule_staff', password: 'Arms@2026' } });
    assert.equal(old.status, 401, 'The old default password must not work');
  });

  // --- add new checks above this line ---

  console.log(`\nAll ${results.length} fix checks PASSED!`);
  await pool.end();
}

run().catch(async (err) => {
  console.error('Fix verification failed:', err);
  await pool.end();
  process.exit(1);
});
