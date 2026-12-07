# Screen-by-screen functionality and SQL

Each section follows the report format: purpose and actions, navigation, SQL queries, CRUD.
All SQL below is copied from the route files in `src/routes/`.

---

## Login (`/login`)

**Purpose:** authenticate any user and send them to the home page for their role.
**Actions:** enter username and password, submit.
**Navigation:** opened from `/` when not logged in; on success goes to `/` and then to the role home (`/staff` for staff). Log out returns here.

| # | SQL | Purpose |
|---|-----|---------|
| Q1 | `SELECT user_id, username, password_hash, first_name, last_name, user_role, is_active FROM user_account WHERE username = $1` | Find the account. The password is checked in the app against the bcrypt hash (BR2: hashes only). Inactive accounts are refused. |
| Q2 | `SELECT s.airport_id, a.iata_code, a.city FROM staff s JOIN airport a ON a.airport_id = s.airport_id WHERE s.user_id = $1` | For staff, load the airport they work at. |
| Q3 | `UPDATE user_account SET last_login = now() WHERE user_id = $1` | Record the login time. |

**CRUD:** Read (Q1, Q2), Update (Q3).

---

## Staff dashboard (`/staff`)

**Purpose:** show the staff member's airport departures with seats sold.
**Actions:** view departures and open a flight; see how many refund requests are waiting.
**Navigation:** reached after staff login or from the "Dashboard" link in the navigation bar.

| # | SQL | Purpose |
|---|-----|---------|
| Q4 | `SELECT f.flight_id, f.flight_number, f.scheduled_departure, f.status, f.gate, ad.iata_code AS destination, lf.tickets_sold, lf.capacity FROM flight f JOIN airport ad ON ad.airport_id = f.destination_airport_id JOIN v_flight_load_factor lf ON lf.flight_id = f.flight_id WHERE f.origin_airport_id = $1 AND f.scheduled_departure BETWEEN now() - interval '1 day' AND now() + interval '14 days' ORDER BY f.scheduled_departure` | Upcoming departures from this airport. Uses the `v_flight_load_factor` view for seats sold and capacity. |

| Q19 | `SELECT COUNT(*)::int AS n FROM refund WHERE status = 'requested'` | Number of refund requests waiting for a decision. |

**CRUD:** Read.

---

## Find a booking (`/staff/bookings`)

**Purpose:** let staff look up a booking by its reference (BR16 area: staff handle bookings at the airport).
**Actions:** type a reference and search; or click any of the 20 most recent bookings.
**Navigation:** "Bookings" in the navigation bar. A matching reference redirects to the booking detail page; an unknown reference shows an error and stays here.

| # | SQL | Purpose |
|---|-----|---------|
| Q5 | `SELECT booking_id FROM booking WHERE booking_reference = $1` | Find the booking for the typed reference (reference is unique, BR: `booking_reference (U)`). |
| Q6 | `SELECT bs.booking_id, bs.booking_reference, bs.status, bs.total_amount, bs.outstanding_amount, bs.currency_code, bs.live_tickets, bs.booking_date, u.first_name \|\| ' ' \|\| u.last_name AS customer FROM v_booking_summary bs JOIN user_account u ON u.user_id = bs.booked_by ORDER BY bs.booking_date DESC, bs.booking_id DESC LIMIT 20` | Recent bookings using the `v_booking_summary` view. |

**CRUD:** Read.

---

## Booking detail (`/staff/bookings/:id`)

**Purpose:** show one booking with its tickets and payments so staff can answer customer questions and work on individual tickets.
**Actions:** view the booking; check in or board each ticket (same actions as the flight passenger list).
**Navigation:** from the booking list or a search; "Back to bookings" returns to the list.

| # | SQL | Purpose |
|---|-----|---------|
| Q7 | `SELECT b.booking_id, b.booking_reference, b.status, b.total_amount, b.amount_paid, b.outstanding_amount, b.currency_code, b.booking_date, b.contact_email, b.contact_phone, u.first_name \|\| ' ' \|\| u.last_name AS customer FROM booking b JOIN user_account u ON u.user_id = b.booked_by WHERE b.booking_id = $1` | Booking header and the customer who made it. Totals are maintained by triggers (`fn_refresh_booking`). |
| Q8 | `SELECT t.ticket_id, t.seat_number, t.fare_amount, t.ticket_status, t.check_in_status, t.boarding_status, p.first_name \|\| ' ' \|\| p.last_name AS passenger, p.passport_number, f.flight_number, f.scheduled_departure, f.status AS flight_status, ao.iata_code AS origin, ad.iata_code AS destination, fc.name AS fare_class FROM ticket t JOIN passenger p ON p.passenger_id = t.passenger_id JOIN flight f ON f.flight_id = t.flight_id JOIN airport ao ON ao.airport_id = f.origin_airport_id JOIN airport ad ON ad.airport_id = f.destination_airport_id JOIN fare_class fc ON fc.fare_class_id = t.fare_class_id WHERE t.booking_id = $1 ORDER BY f.scheduled_departure, t.ticket_id` | All tickets with passenger, flight and fare class (Booking 1:N Ticket, BR8). |
| Q9 | `SELECT payment_id, amount, currency_code, payment_method, transaction_reference, payment_status, installment_number, payment_date FROM payment WHERE booking_id = $1 ORDER BY payment_date, payment_id` | Payments including instalments and failed attempts (BR12). |

**CRUD:** Read.

---

## Flight passenger list and check-in (`/staff/flights/:id`)

**Purpose:** gate and check-in view of one flight: who is booked, seat, check-in and boarding state. Staff check passengers in, assign seats and mark them boarded (BR16: only staff can check in; only active tickets).
**Actions:** enter a seat (row number and letter A-F) and press "Check in"; press "Mark boarded" for checked-in passengers. The same buttons appear on the booking detail page.
**Navigation:** click a flight number on the staff dashboard. Booking references link to the booking detail; "Back to dashboard" returns.

| # | SQL | Purpose |
|---|-----|---------|
| Q10 | `SELECT f.flight_id, f.flight_number, f.status, f.gate, f.terminal, f.scheduled_departure, f.scheduled_arrival, ao.iata_code AS origin, ad.iata_code AS destination, lf.tickets_sold, lf.capacity FROM flight f JOIN airport ao ON ao.airport_id = f.origin_airport_id JOIN airport ad ON ad.airport_id = f.destination_airport_id JOIN v_flight_load_factor lf ON lf.flight_id = f.flight_id WHERE f.flight_id = $1` | Flight header with route and seats sold. |
| Q11 | `SELECT t.ticket_id, t.seat_number, t.ticket_status, t.check_in_status, t.boarding_status, p.first_name \|\| ' ' \|\| p.last_name AS passenger, fc.name AS fare_class, b.booking_id, b.booking_reference FROM ticket t JOIN passenger p ON p.passenger_id = t.passenger_id JOIN fare_class fc ON fc.fare_class_id = t.fare_class_id JOIN booking b ON b.booking_id = t.booking_id WHERE t.flight_id = $1 AND t.ticket_status IN ('active', 'used') ORDER BY t.seat_number NULLS LAST, p.last_name, p.first_name` | Passenger list for the flight. |
| Q12 | `CALL sp_check_in($1, $2, $3)` | Stored procedure: sets `check_in_status = 'checked_in'`, `checked_in_by` and the seat. The trigger `trg_ticket_update` (fn_ticket_update) rejects non-active tickets, bookings that are not fully paid, flights that are closed, and a missing seat. The `UNIQUE (flight_id, seat_number)` constraint stops two passengers sharing a seat (BR9); the procedure turns that into a readable message. |
| Q13 | `UPDATE ticket SET boarding_status = 'boarded' WHERE ticket_id = $1 AND ticket_status = 'active' AND check_in_status = 'checked_in' AND boarding_status = 'not_boarded'` | Mark boarded. The same trigger refuses boarding unless the passenger is checked in. |

**CRUD:** Read (Q10, Q11), Update (Q12, Q13).

---

## Baggage (`/staff/tickets/:id/baggage`)

**Purpose:** tag and weigh a passenger's bags, show excess baggage fees, and track each bag's status (BR16: only staff handle baggage; BR17: excess above the fare class allowance is charged).
**Actions:** add a bag (tag number, weight, type); change a bag's status (checked_in, loaded, arrived, collected, lost); remove a bag that was tagged by mistake (only while it is still at check-in).
**Navigation:** the "Baggage" link next to any checked-in ticket on the booking detail or flight passenger list. "Back to booking" returns.

| # | SQL | Purpose |
|---|-----|---------|
| Q14 | `SELECT t.ticket_id, t.seat_number, t.ticket_status, t.check_in_status, p.first_name \|\| ' ' \|\| p.last_name AS passenger, f.flight_number, f.scheduled_departure, fc.name AS fare_class, fc.baggage_allowance_kg, b.booking_id, b.booking_reference FROM ticket t JOIN passenger p ON p.passenger_id = t.passenger_id JOIN flight f ON f.flight_id = t.flight_id JOIN fare_class fc ON fc.fare_class_id = t.fare_class_id JOIN booking b ON b.booking_id = t.booking_id WHERE t.ticket_id = $1` | Ticket, passenger, flight and the allowance for the fare class. |
| Q15 | `SELECT bg.baggage_id, bg.tag_number, bg.weight_kg, bg.baggage_type, bg.status, bg.excess_fee, u.first_name \|\| ' ' \|\| u.last_name AS handled_by FROM baggage bg LEFT JOIN user_account u ON u.user_id = bg.handled_by WHERE bg.ticket_id = $1 ORDER BY bg.baggage_id` | Bags already tagged for the ticket. |
| Q16 | `CALL sp_add_baggage($1, $2, $3, $4, $5, NULL)` | Stored procedure inserting the bag. Trigger `trg_baggage_validate` (fn_baggage_validate) requires an active, checked-in ticket and a staff handler, and sets `excess_fee` = kg over the allowance x 10 per kg. `tag_number` is UNIQUE; weight is CHECKed to 0-60 kg. |
| Q17 | `UPDATE baggage SET status = $1, handled_by = $2 WHERE baggage_id = $3` | Update a bag's status; `handled_by` records which staff member did it. The status CHECK limits the allowed values. |
| Q18 | `DELETE FROM baggage WHERE baggage_id = $1 AND status = 'checked_in'` | Remove a mistaken bag, only if it has not yet been loaded. |

**CRUD:** Create (Q16), Read (Q14, Q15), Update (Q17), Delete (Q18).

---

## Refund queue (`/staff/refunds`)

**Purpose:** let staff review customer refund requests and approve or reject them (BR13-BR15). Fees and percentages were already calculated by the database from `refund_policy` when the customer made the request.
**Actions:** approve a request; reject it with a mandatory reason; view recent decisions (including automatic refunds from cancelled flights, shown as "Automatic").
**Navigation:** "Refunds" in the navigation bar, or the "review them" link on the dashboard. Booking references link to the booking detail.

| # | SQL | Purpose |
|---|-----|---------|
| Q20 | `SELECT pr.*, b.booking_id FROM v_pending_refunds pr JOIN booking b ON b.booking_reference = pr.booking_reference ORDER BY pr.requested_at` | Pending requests via the `v_pending_refunds` view, plus the booking id for the link. |
| Q21 | `SELECT r.refund_id, r.refund_type, r.status, r.original_amount, r.cancellation_fee, r.refund_amount, r.rejection_reason, r.processed_at, p.first_name \|\| ' ' \|\| p.last_name AS passenger, f.flight_number, COALESCE(su.first_name \|\| ' ' \|\| su.last_name, au.first_name \|\| ' ' \|\| au.last_name, 'Automatic') AS decided_by FROM refund r JOIN ticket t ON t.ticket_id = r.ticket_id JOIN passenger p ON p.passenger_id = t.passenger_id JOIN flight f ON f.flight_id = t.flight_id LEFT JOIN user_account su ON su.user_id = r.processed_by_staff LEFT JOIN user_account au ON au.user_id = r.processed_by_admin WHERE r.status <> 'requested' ORDER BY r.processed_at DESC NULLS LAST, r.refund_id DESC LIMIT 15` | Recent decisions. The two LEFT JOINs show whether staff, an admin or nobody (automatic refund, BR14) processed each one. |
| Q22 | `CALL sp_process_refund($1, $2, true, NULL)` | Approve. The procedure checks the caller is staff or admin and records them in `processed_by_staff` / `processed_by_admin` (BR15: at most one). Triggers then set the ticket to `refunded`, free the seat and recalculate the booking totals. |
| Q23 | `CALL sp_process_refund($1, $2, false, $3)` | Reject with a reason. The CHECK constraint `ck_refund_rejection` makes a reason mandatory. |

**CRUD:** Read (Q20, Q21), Update (Q22, Q23).
