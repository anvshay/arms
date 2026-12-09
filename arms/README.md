# ARMS — Airline Reservation & Management System

Full-stack PostgreSQL + Express + React (Vite + Tailwind) implementation of the ARMS application plan.

## Repository Layout

- `db/arms_schema.sql` — Base PostgreSQL 13+ DDL (24 tables, 13 trigger groups, 10 procedures, 1 search function, 6 views).
- `db/arms_additions.sql` — Additional helpers (`fn_refund_quote`, `sp_board_passenger`, `sp_create_staff_user`, `sp_create_crew_user`, `sp_create_admin_user`, `sp_enroll_loyalty`, `fn_available_seats`).
- `db/seed.sql` — Sample airports, fleet, fare classes, refund policies, 10 flights, passengers, bookings, payments, baggage, refunds, and loyalty ledger.
- `db/seed-users.js` — Updates all 10 demo accounts with bcrypt hashes for `Password123!`.
- `server/` — Thin Express REST API using `pg` (`node-postgres` Pool) with raw parameterised SQL, JWT auth, and SQLSTATE error mapping (`errors.js`).
- `client/` — React + Vite + Tailwind CSS v4 frontend covering screens S1–S24 across public, customer, staff, crew, and admin roles.

## Setup

1. Create and populate the PostgreSQL database:
   ```powershell
   createdb -U postgres arms
   psql -U postgres -d arms -f db/arms_schema.sql
   psql -U postgres -d arms -f db/arms_additions.sql
   psql -U postgres -d arms -f db/seed.sql
   ```
2. Configure `server/.env` (copy from `server/.env.example`) with your `DATABASE_URL` and `JWT_SECRET`.
3. Install dependencies and hash demo passwords:
   ```powershell
   cd server
   npm install
   node ../db/seed-users.js
   npm start
   ```
4. Start the React frontend:
   ```powershell
   cd client
   npm install
   npm run dev
   ```

## Demo Accounts (Password: `Password123!`)

| Role | Username | Notes |
| --- | --- | --- |
| Customer | `anushay` | Has saved passengers (including expired passport `PK881004`), loyalty account, and bookings |
| Customer | `sara` | Has partially paid delayed flight booking with failed payment |
| Customer | `omar` | Has pending unpaid booking & near-full flight booking |
| Staff | `hasnain` | Base: `KHI` — Check-in, baggage, refund queue, flight ops board |
| Staff | `ayesha_staff` | Base: `LHE` |
| Crew | `capt_tariq` | Captain (`KHI`), active, valid licence |
| Crew | `fo_bilal` | First Officer (`KHI`), active, valid licence |
| Crew | `purser_zara` | Purser (`KHI`), active, valid licence |
| Crew | `crew_expired` | Cabin Crew (`KHI`), **expired licence** (for BR18 test) |
| Admin | `nabiha` | Full admin console, reports, fleet, scheduling, crew assignment, users |

## Currency

ARMS is single-currency (PKR). `booking.currency_code` is kept in the schema, but the API always sets it to `PKR`.

## Tests

With the API running against a freshly seeded database (schema, additions, seed):

```powershell
cd server
npm run test:checklist   # the 16 scenarios of the application plan
npm run test:fixes       # seat rules, passport lookup, edit screens, input rules
```

Re-create the database before each run: the tests change data.
