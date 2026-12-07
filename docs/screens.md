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
**Actions:** view only.
**Navigation:** reached after staff login or from the "Dashboard" link in the navigation bar.

| # | SQL | Purpose |
|---|-----|---------|
| Q4 | `SELECT f.flight_id, f.flight_number, f.scheduled_departure, f.status, f.gate, ad.iata_code AS destination, lf.tickets_sold, lf.capacity FROM flight f JOIN airport ad ON ad.airport_id = f.destination_airport_id JOIN v_flight_load_factor lf ON lf.flight_id = f.flight_id WHERE f.origin_airport_id = $1 AND f.scheduled_departure BETWEEN now() - interval '1 day' AND now() + interval '14 days' ORDER BY f.scheduled_departure` | Upcoming departures from this airport. Uses the `v_flight_load_factor` view for seats sold and capacity. |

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
**Actions:** view only on this page (check-in, boarding and baggage actions are added by later screens).
**Navigation:** from the booking list or a search; "Back to bookings" returns to the list.

| # | SQL | Purpose |
|---|-----|---------|
| Q7 | `SELECT b.booking_id, b.booking_reference, b.status, b.total_amount, b.amount_paid, b.outstanding_amount, b.currency_code, b.booking_date, b.contact_email, b.contact_phone, u.first_name \|\| ' ' \|\| u.last_name AS customer FROM booking b JOIN user_account u ON u.user_id = b.booked_by WHERE b.booking_id = $1` | Booking header and the customer who made it. Totals are maintained by triggers (`fn_refresh_booking`). |
| Q8 | `SELECT t.ticket_id, t.seat_number, t.fare_amount, t.ticket_status, t.check_in_status, t.boarding_status, p.first_name \|\| ' ' \|\| p.last_name AS passenger, p.passport_number, f.flight_number, f.scheduled_departure, f.status AS flight_status, ao.iata_code AS origin, ad.iata_code AS destination, fc.name AS fare_class FROM ticket t JOIN passenger p ON p.passenger_id = t.passenger_id JOIN flight f ON f.flight_id = t.flight_id JOIN airport ao ON ao.airport_id = f.origin_airport_id JOIN airport ad ON ad.airport_id = f.destination_airport_id JOIN fare_class fc ON fc.fare_class_id = t.fare_class_id WHERE t.booking_id = $1 ORDER BY f.scheduled_departure, t.ticket_id` | All tickets with passenger, flight and fare class (Booking 1:N Ticket, BR8). |
| Q9 | `SELECT payment_id, amount, currency_code, payment_method, transaction_reference, payment_status, installment_number, payment_date FROM payment WHERE booking_id = $1 ORDER BY payment_date, payment_id` | Payments including instalments and failed attempts (BR12). |

**CRUD:** Read.
