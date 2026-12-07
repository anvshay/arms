# ARMS - Airline Reservation and Management System

CS 341 Database Systems course project. Node.js + Express + EJS on top of PostgreSQL.
All business rules live in the database (constraints, triggers, stored procedures);
the web app only calls them.

## Setup

1. Install Node.js 18+ and PostgreSQL 13+.
2. Create the database and load the schema and sample data:

   ```
   createdb arms
   psql -d arms -v ON_ERROR_STOP=1 -f db/arms_schema.sql
   psql -d arms -v ON_ERROR_STOP=1 -f db/arms_seed.sql
   ```

   To start over, run the schema script again (it drops and recreates every table), then the seed script.
3. Copy `.env.example` to `.env` and fill in your PostgreSQL password.
4. Install and run:

   ```
   npm install
   npm start
   ```

   Open http://localhost:3000

## Demo accounts (password for all: `Password123`)

| Role     | Username                                         |
|----------|--------------------------------------------------|
| Staff    | `staff_khi`, `staff_lhe`, `staff_isb`            |
| Admin    | `admin_ops`, `admin_fin`                         |
| Customer | `ayesha`, `omar`, `zainab`, `usman`              |

## Project layout

```
db/            schema (tables, triggers, procedures, views) and seed data
src/app.js     server setup
src/db.js      PostgreSQL connection pool
src/routes/    one file per role (auth, staff, ...)
src/views/     EJS pages
public/        CSS
docs/screens.md  per-screen purpose, navigation, SQL and CRUD (feeds the report)
```
