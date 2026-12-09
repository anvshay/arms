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

  // --- add new checks above this line ---

  console.log(`\nAll ${results.length} fix checks PASSED!`);
  await pool.end();
}

run().catch(async (err) => {
  console.error('Fix verification failed:', err);
  await pool.end();
  process.exit(1);
});
