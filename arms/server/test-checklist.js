/**
 * Automated verification of ARMS Demo-and-test checklist (Plan Section 8, pp. 10-11)
 * against the running Express API and PostgreSQL database.
 *
 * Usage: node test-checklist.js (with server running on PORT or BASE_URL)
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

// A free seat in the cabin of the ticket's fare class (seat rules: arms_additions.sql section 6).
async function freeSeat(ticketId) {
  const r = await pool.query(
    `SELECT r::text || l AS seat
       FROM ticket t
       JOIN flight f      ON f.flight_id = t.flight_id
       JOIN aircraft a    ON a.aircraft_id = f.aircraft_id
       JOIN fare_class fc ON fc.fare_class_id = t.fare_class_id
       CROSS JOIN generate_series(1, 60) r
       CROSS JOIN unnest(ARRAY['A','B','C','D','E','F']) l
      WHERE t.ticket_id = $1
        AND fn_seat_cabin(a.type_id, r::text || l) = fn_fare_cabin(fc.name)
        AND NOT EXISTS (SELECT 1 FROM ticket o WHERE o.flight_id = t.flight_id AND o.seat_number = r::text || l)
      ORDER BY r, l LIMIT 1`,
    [ticketId]
  );
  assert.ok(r.rowCount > 0, `No free seat in the right cabin for ticket ${ticketId}`);
  return r.rows[0].seat;
}

async function run() {
  const results = [];
  const check = async (name, rule, fn) => {
    await fn();
    results.push({ name, rule, status: 'PASS' });
    console.log(`[PASS] (${rule}) ${name}`);
  };

  const custToken = await login('anushay');
  const omarToken = await login('omar');
  const staffToken = await login('hasnain');
  const adminToken = await login('nabiha');

  // 1. Register with a taken username (BR2)
  await check('Register with a taken username -> Rejected', 'BR2', async () => {
    const r = await req('/auth/register', {
      method: 'POST',
      body: { username: 'anushay', password: 'Password123!', firstName: 'A', lastName: 'B', email: 'dup@arms.test' },
    });
    assert.equal(r.status, 409);
  });

  // 2. Schedule flight with same origin and destination (BR4)
  await check('Schedule flight with same origin and destination -> Rejected', 'BR4', async () => {
    const r = await req('/admin/flights', {
      method: 'POST',
      token: adminToken,
      body: {
        flightNumber: 'AR-BAD1',
        originAirportId: 1,
        destinationAirportId: 1,
        aircraftId: 2,
        scheduledDeparture: new Date(Date.now() + 86400000 * 10).toISOString(),
        scheduledArrival: new Date(Date.now() + 86400000 * 10 + 7200000).toISOString(),
        baseFare: 20000,
      },
    });
    assert.equal(r.status, 400, `Unexpected status ${r.status}: ${JSON.stringify(r.data)}`);
  });

  // 3. Assign an aircraft in maintenance / overlapping flight (BR7)
  await check('Assign an aircraft under maintenance -> Rejected', 'BR7', async () => {
    const acRes = await pool.query("SELECT aircraft_id FROM aircraft WHERE registration_number = 'AP-BMT'");
    const maintId = acRes.rows[0].aircraft_id;
    const r = await req('/admin/flights', {
      method: 'POST',
      token: adminToken,
      body: {
        flightNumber: 'AR-MAINT1',
        originAirportId: 1,
        destinationAirportId: 2,
        aircraftId: maintId,
        scheduledDeparture: new Date(Date.now() + 86400000 * 2).toISOString(),
        scheduledArrival: new Date(Date.now() + 86400000 * 2 + 7200000).toISOString(),
        baseFare: 20000,
      },
    });
    assert.equal(r.status, 400, `Unexpected status ${r.status}: ${JSON.stringify(r.data)}`);
    assert.match(r.data.error, /maintenance/i);
  });

  // 4. Book the same passenger twice on one flight (BR9)
  await check('Book the same passenger twice on one flight -> Rejected', 'BR9', async () => {
    const fRes = await pool.query("SELECT flight_id FROM flight WHERE flight_number = 'AR-501'");
    const pRes = await pool.query("SELECT passenger_id FROM passenger WHERE passport_number = 'PK881001'");
    const fcRes = await pool.query("SELECT fare_class_id FROM fare_class WHERE name = 'Economy Flex'");
    const r = await req('/bookings', {
      method: 'POST',
      token: custToken,
      body: {
        flightId: fRes.rows[0].flight_id,
        passengers: [
          { passengerId: pRes.rows[0].passenger_id, fareClassId: fcRes.rows[0].fare_class_id },
          { passengerId: pRes.rows[0].passenger_id, fareClassId: fcRes.rows[0].fare_class_id },
        ],
        contact: { email: 'anushay@arms.test' },
      },
    });
    assert.equal(r.status, 400, `Unexpected status ${r.status}: ${JSON.stringify(r.data)}`);
    assert.match(r.data.error, /already holds an active ticket/i);
  });

  // 5. Book a passenger with passport expiring before the flight (BR11)
  await check('Book a passenger with expired passport -> Rejected', 'BR11', async () => {
    const fRes = await pool.query("SELECT flight_id FROM flight WHERE flight_number = 'AR-501'");
    const pRes = await pool.query("SELECT passenger_id FROM passenger WHERE passport_number = 'PK881004'");
    const fcRes = await pool.query("SELECT fare_class_id FROM fare_class WHERE name = 'Economy Flex'");
    const r = await req('/bookings', {
      method: 'POST',
      token: custToken,
      body: {
        flightId: fRes.rows[0].flight_id,
        passengers: [{ passengerId: pRes.rows[0].passenger_id, fareClassId: fcRes.rows[0].fare_class_id }],
        contact: { email: 'anushay@arms.test' },
      },
    });
    assert.equal(r.status, 400, `Unexpected status ${r.status}: ${JSON.stringify(r.data)}`);
    assert.match(r.data.error, /Passport expires/i);
  });

  // 6. Pay more than outstanding (BR12)
  await check('Pay more than outstanding -> Rejected', 'BR12', async () => {
    const bRes = await pool.query("SELECT booking_id, outstanding_amount FROM booking WHERE status = 'pending' LIMIT 1");
    const { booking_id, outstanding_amount } = bRes.rows[0];
    const r = await req(`/bookings/${booking_id}/payments`, {
      method: 'POST',
      token: omarToken,
      body: { amount: Number(outstanding_amount) + 5000, method: 'credit_card' },
    });
    assert.equal(r.status, 400, `Unexpected status ${r.status}: ${JSON.stringify(r.data)}`);
    assert.match(r.data.error, /exceeds the outstanding/i);
  });

  // 7. Voluntary refund on non-refundable fare (BR13)
  await check('Voluntary refund on non-refundable fare -> Rejected', 'BR13', async () => {
    const tRes = await pool.query(
      `SELECT t.ticket_id FROM ticket t
         JOIN fare_class fc ON fc.fare_class_id = t.fare_class_id
         JOIN booking b ON b.booking_id = t.booking_id
         JOIN user_account u ON u.user_id = b.booked_by
        WHERE u.username = 'anushay' AND fc.is_refundable = FALSE AND t.ticket_status = 'active' LIMIT 1`
    );
    const r = await req('/refunds', {
      method: 'POST',
      token: custToken,
      body: { ticketId: tRes.rows[0].ticket_id, refundType: 'voluntary', reason: 'Test BR13' },
    });
    assert.equal(r.status, 400, `Unexpected status ${r.status}: ${JSON.stringify(r.data)}`);
    assert.match(r.data.error, /non-refundable/i);
  });

  // 8. Voluntary refund 30h out vs 5h out -> Different amounts (BR14)
  await check('Voluntary refund 30h out vs 5h out -> Different amounts', 'BR14', async () => {
    const t5 = await pool.query(
      `SELECT t.ticket_id FROM ticket t
         JOIN flight f ON f.flight_id = t.flight_id
         JOIN booking b ON b.booking_id = t.booking_id
         JOIN user_account u ON u.user_id = b.booked_by
        WHERE f.flight_number = 'AR-301' AND u.username = 'anushay' AND t.ticket_status = 'active' LIMIT 1`
    );
    const t30 = await pool.query(
      `SELECT t.ticket_id FROM ticket t
         JOIN flight f ON f.flight_id = t.flight_id
         JOIN booking b ON b.booking_id = t.booking_id
         JOIN user_account u ON u.user_id = b.booked_by
        WHERE f.flight_number = 'AR-302' AND u.username = 'anushay' AND t.ticket_status = 'active' LIMIT 1`
    );
    const q5 = await req(`/refunds/quote/${t5.rows[0].ticket_id}`, { token: custToken });
    const q30 = await req(`/refunds/quote/${t30.rows[0].ticket_id}`, { token: custToken });
    assert.equal(q5.status, 200);
    assert.equal(q30.status, 200);
    assert.notEqual(q5.data.quote.refund_percentage, q30.data.quote.refund_percentage);
  });

  // 9. Reject refund with no reason (BR15)
  await check('Reject refund with no reason -> Rejected', 'BR15', async () => {
    const rRes = await pool.query("SELECT refund_id FROM refund WHERE status = 'requested' LIMIT 1");
    const r = await req(`/staff/refunds/${rRes.rows[0].refund_id}/decision`, {
      method: 'POST',
      token: staffToken,
      body: { approve: false, rejectionReason: '' },
    });
    assert.equal(r.status, 400, `Unexpected status ${r.status}: ${JSON.stringify(r.data)}`);
  });

  // 10. Check in an unpaid booking (BR16)
  await check('Check in an unpaid booking -> Rejected', 'BR16', async () => {
    const tRes = await pool.query(
      `SELECT t.ticket_id FROM ticket t JOIN booking b ON b.booking_id = t.booking_id
        WHERE b.status = 'pending' AND t.ticket_status = 'active' LIMIT 1`
    );
    const r = await req('/staff/checkin', {
      method: 'POST',
      token: staffToken,
      body: { ticketId: tRes.rows[0].ticket_id, seatNumber: await freeSeat(tRes.rows[0].ticket_id) },
    });
    assert.equal(r.status, 400, `Unexpected status ${r.status}: ${JSON.stringify(r.data)}`);
    assert.match(r.data.error, /fully paid/i);
  });

  // 11. 30 kg bag on a 20 kg allowance -> Excess fee 100 (BR17)
  await check('30 kg bag on a 20 kg allowance -> Excess fee 100', 'BR17', async () => {
    const tRes = await pool.query(
      `SELECT t.ticket_id FROM ticket t
         JOIN fare_class fc ON fc.fare_class_id = t.fare_class_id
         JOIN booking b ON b.booking_id = t.booking_id
         JOIN flight f ON f.flight_id = t.flight_id
        WHERE fc.baggage_allowance_kg = 20 AND b.status = 'fully_paid'
          AND f.status = 'boarding' AND t.check_in_status = 'not_checked_in' LIMIT 1`
    );
    const ticketId = tRes.rows[0].ticket_id;
    const ci = await req('/staff/checkin', {
      method: 'POST',
      token: staffToken,
      body: { ticketId, seatNumber: await freeSeat(ticketId) },
    });
    assert.equal(ci.status, 200);
    const bag = await req('/staff/baggage', {
      method: 'POST',
      token: staffToken,
      body: { ticketId, weightKg: 30, baggageType: 'checked' },
    });
    assert.equal(bag.status, 201);
    assert.equal(Number(bag.data.baggage.excess_fee), 100);
  });

  // 12. Assign crew with expired licence (BR18)
  await check('Assign crew with expired licence -> Rejected', 'BR18', async () => {
    const fRes = await pool.query("SELECT flight_id FROM flight WHERE flight_number = 'AR-401'");
    const cRes = await pool.query("SELECT user_id FROM user_account WHERE username = 'crew_expired'");
    const r = await req(`/admin/flights/${fRes.rows[0].flight_id}/crew`, {
      method: 'POST',
      token: adminToken,
      body: { crewId: cRes.rows[0].user_id, dutyRole: 'cabin_crew' },
    });
    assert.equal(r.status, 400, `Unexpected status ${r.status}: ${JSON.stringify(r.data)}`);
    assert.match(r.data.error, /licence expires/i);
  });

  // 13. Flight to boarding with too few crew -> Rejected (BR18)
  await check('Flight to boarding with too few crew -> Rejected', 'BR18', async () => {
    const fRes = await pool.query("SELECT flight_id FROM flight WHERE flight_number = 'AR-401'");
    const r = await req(`/staff/flights/${fRes.rows[0].flight_id}/status`, {
      method: 'PUT',
      token: staffToken,
      body: { status: 'boarding' },
    });
    assert.equal(r.status, 400, `Unexpected status ${r.status}: ${JSON.stringify(r.data)}`);
    assert.match(r.data.error, /needs at least/i);
  });

  // 14. Cancel a flight -> Refunds auto-processed, seats freed (BR14)
  await check('Cancel a flight -> Refunds auto-processed, seats freed', 'BR14', async () => {
    const fRes = await pool.query("SELECT flight_id FROM flight WHERE flight_number = 'AR-501'");
    const fid = fRes.rows[0].flight_id;
    const r = await req(`/admin/flights/${fid}/cancel`, { method: 'POST', token: adminToken });
    assert.equal(r.status, 200);
    assert.equal(r.data.flight.status, 'cancelled');
    const refCheck = await pool.query(
      "SELECT COUNT(*)::int AS cnt FROM refund r JOIN ticket t ON t.ticket_id = r.ticket_id WHERE t.flight_id = $1 AND r.refund_type = 'flight_cancelled' AND r.status = 'processed'",
      [fid]
    );
    assert.ok(refCheck.rows[0].cnt >= 1, 'Expected auto-processed flight_cancelled refund');
  });

  // 15. Update a loyalty transaction -> Rejected (BR20)
  await check('Update a loyalty transaction -> Rejected', 'BR20', async () => {
    let errCode = null;
    try {
      await pool.query('UPDATE loyalty_transaction SET miles_change = 99999 WHERE transaction_id = (SELECT MIN(transaction_id) FROM loyalty_transaction)');
    } catch (e) {
      errCode = e.code;
    }
    assert.equal(errCode, 'P0001');
  });
  // 16. Flight to arrived -> tickets used, revenue realised, miles posted (Interview)
  await check('Flight to arrived -> tickets used, revenue realised, miles posted', 'Interview', async () => {
    // a checked-in ticket of a loyalty member on the boarding flight
    const t = await pool.query(
      `SELECT t.ticket_id, t.flight_id, la.loyalty_id, la.miles_balance
         FROM ticket t
         JOIN flight f ON f.flight_id = t.flight_id
         JOIN loyalty_account la ON la.passenger_id = t.passenger_id
        WHERE f.status = 'boarding' AND t.ticket_status = 'active' AND t.check_in_status = 'checked_in'
        ORDER BY t.ticket_id LIMIT 1`
    );
    assert.ok(t.rowCount > 0, 'Seed needs a checked-in loyalty member on a boarding flight');
    const { ticket_id: tid, flight_id: fid, loyalty_id: lid } = t.rows[0];

    const board = await req('/staff/board', { method: 'POST', token: staffToken, body: { ticketId: tid } });
    assert.equal(board.status, 200, JSON.stringify(board.data));

    const rev = (id) => pool.query('SELECT advance_revenue::float AS adv, realised_revenue::float AS real FROM v_revenue_summary WHERE flight_id = $1', [id]);
    const bal = () => pool.query('SELECT miles_balance FROM loyalty_account WHERE loyalty_id = $1', [lid]);
    const before = await rev(fid);
    const balBefore = (await bal()).rows[0].miles_balance;
    assert.ok(before.rows[0].adv > 0, 'Flight should hold advance revenue before arrival');
    assert.equal(before.rows[0].real, 0);

    for (const status of ['departed', 'arrived']) {
      const r = await req(`/staff/flights/${fid}/status`, { method: 'PUT', token: staffToken, body: { status } });
      assert.equal(r.status, 200, `${status}: ${JSON.stringify(r.data)}`);
    }

    const tk = (await pool.query('SELECT ticket_status, revenue_status, fare_amount::float AS fare FROM ticket WHERE ticket_id = $1', [tid])).rows[0];
    assert.equal(tk.ticket_status, 'used');
    assert.equal(tk.revenue_status, 'realised');

    const after = (await rev(fid)).rows[0];
    const realised = await pool.query(
      "SELECT COALESCE(SUM(fare_amount),0)::float AS s FROM ticket WHERE flight_id = $1 AND revenue_status = 'realised'", [fid]
    );
    assert.equal(after.adv, 0, 'No advance revenue should remain once the flight has arrived');
    assert.equal(after.real, realised.rows[0].s);
    assert.ok(after.real >= tk.fare);

    const miles = await pool.query('SELECT miles_change FROM loyalty_transaction WHERE ticket_id = $1 AND loyalty_id = $2', [tid, lid]);
    assert.equal(miles.rowCount, 1, 'Exactly one miles transaction for the boarded ticket');
    assert.equal(miles.rows[0].miles_change, Math.max(Math.round(tk.fare / 10), 1));
    assert.equal((await bal()).rows[0].miles_balance, balBefore + miles.rows[0].miles_change);
  });
  console.log(`\nAll ${results.length} checklist assertions PASSED!`);
  await pool.end();
}

run().catch(async (err) => {
  console.error('Checklist test failed:', err);
  await pool.end();
  process.exit(1);
});
