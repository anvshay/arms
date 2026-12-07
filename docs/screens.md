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
