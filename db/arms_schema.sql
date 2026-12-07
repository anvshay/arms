-- ============================================================================
-- ARMS: Airline Reservation and Management System
-- PostgreSQL 13+ DDL  (tables, constraints, triggers, procedures, views)
--
-- Usage:   createdb arms
--          psql -d arms -f arms_schema.sql
-- The script is re-runnable: it drops existing ARMS tables first.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS btree_gist;   -- needed for the aircraft-overlap exclusion constraint

DROP TABLE IF EXISTS
    passenger_assistance, flight_delay, special_request, maintenance_record,
    loyalty_transaction, loyalty_account, refund, flight_crew, baggage, payment,
    ticket, booking, flight, refund_policy, fare_class, aircraft, aircraft_type,
    passenger, crew, staff, admin, customer, airport, user_account
CASCADE;

-- ============================================================================
-- 1. TABLES
-- ============================================================================

-- ---------- Users and role subtypes (disjoint, total specialization) --------
CREATE TABLE user_account (
    user_id        INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username       VARCHAR(50)  NOT NULL UNIQUE,
    password_hash  VARCHAR(255) NOT NULL,
    first_name     VARCHAR(50)  NOT NULL,
    last_name      VARCHAR(50)  NOT NULL,
    email          VARCHAR(120) NOT NULL UNIQUE,
    phone          VARCHAR(20),
    user_role      VARCHAR(10)  NOT NULL
                   CHECK (user_role IN ('customer','admin','staff','crew')),
    is_active      BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    last_login     TIMESTAMPTZ,
    CONSTRAINT ck_user_email CHECK (position('@' IN email) > 1)
);

CREATE TABLE airport (
    airport_id          INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    iata_code           CHAR(3)      NOT NULL UNIQUE,
    icao_code           CHAR(4)      UNIQUE,
    name                VARCHAR(120) NOT NULL,
    city                VARCHAR(80)  NOT NULL,
    country             VARCHAR(80)  NOT NULL,
    timezone            VARCHAR(50)  NOT NULL,
    number_of_terminals INT          NOT NULL DEFAULT 1 CHECK (number_of_terminals > 0)
);

CREATE TABLE customer (
    user_id                  INT PRIMARY KEY REFERENCES user_account(user_id) ON DELETE CASCADE,
    preferred_payment_method VARCHAR(20)
        CHECK (preferred_payment_method IN ('credit_card','wire','bank_transfer','cash')),
    registration_date        DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE TABLE admin (
    user_id         INT PRIMARY KEY REFERENCES user_account(user_id) ON DELETE CASCADE,
    employee_number VARCHAR(20) NOT NULL UNIQUE,
    department      VARCHAR(60),
    access_level    INT NOT NULL DEFAULT 1 CHECK (access_level BETWEEN 1 AND 3),
    hire_date       DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE TABLE staff (
    user_id         INT PRIMARY KEY REFERENCES user_account(user_id) ON DELETE CASCADE,
    employee_number VARCHAR(20) NOT NULL UNIQUE,
    position        VARCHAR(60) NOT NULL,
    hire_date       DATE NOT NULL DEFAULT CURRENT_DATE,
    airport_id      INT NOT NULL REFERENCES airport(airport_id)
);

CREATE TABLE crew (
    user_id         INT PRIMARY KEY REFERENCES user_account(user_id) ON DELETE CASCADE,
    crew_role       VARCHAR(15) NOT NULL
        CHECK (crew_role IN ('captain','first_officer','purser','cabin_crew')),
    license_number  VARCHAR(30) NOT NULL UNIQUE,
    license_expiry  DATE        NOT NULL,
    hire_date       DATE        NOT NULL DEFAULT CURRENT_DATE,
    status          VARCHAR(12) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active','on_leave','suspended','retired')),
    base_airport_id INT NOT NULL REFERENCES airport(airport_id)
);

-- ---------- Passengers ------------------------------------------------------
CREATE TABLE passenger (
    passenger_id         INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    first_name           VARCHAR(50) NOT NULL,
    last_name            VARCHAR(50) NOT NULL,
    date_of_birth        DATE        NOT NULL CHECK (date_of_birth >= DATE '1900-01-01'),
    gender               VARCHAR(10) CHECK (gender IN ('male','female','other')),
    nationality          VARCHAR(60) NOT NULL,
    passport_number      VARCHAR(20) NOT NULL UNIQUE,
    passport_expiry      DATE        NOT NULL,
    email                VARCHAR(120),
    phone                VARCHAR(20),
    saved_by_customer_id INT REFERENCES customer(user_id) ON DELETE SET NULL,
    linked_user_id       INT UNIQUE REFERENCES customer(user_id) ON DELETE SET NULL
);

-- ---------- Fleet -----------------------------------------------------------
CREATE TABLE aircraft_type (
    type_id           INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    manufacturer      VARCHAR(50) NOT NULL,
    model             VARCHAR(50) NOT NULL,
    economy_seats     INT NOT NULL CHECK (economy_seats  >= 0),
    business_seats    INT NOT NULL DEFAULT 0 CHECK (business_seats >= 0),
    first_seats       INT NOT NULL DEFAULT 0 CHECK (first_seats    >= 0),
    max_range_km      INT NOT NULL CHECK (max_range_km > 0),
    min_crew_required INT NOT NULL CHECK (min_crew_required > 0),
    -- BR6: capacity is derived, never typed in by hand
    total_seats       INT GENERATED ALWAYS AS (economy_seats + business_seats + first_seats) STORED,
    UNIQUE (manufacturer, model)
);

CREATE TABLE aircraft (
    aircraft_id           INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    registration_number   VARCHAR(15) NOT NULL UNIQUE,
    manufacture_year      INT NOT NULL CHECK (manufacture_year BETWEEN 1950 AND 2100),
    status                VARCHAR(12) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active','maintenance','retired')),
    last_maintenance_date DATE,
    type_id               INT NOT NULL REFERENCES aircraft_type(type_id)
);

-- ---------- Fares and refund policy ----------------------------------------
CREATE TABLE fare_class (
    fare_class_id         INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name                  VARCHAR(30)  NOT NULL UNIQUE,
    baggage_allowance_kg  NUMERIC(5,1) NOT NULL CHECK (baggage_allowance_kg >= 0),
    base_price_multiplier NUMERIC(4,2) NOT NULL CHECK (base_price_multiplier > 0),
    is_refundable         BOOLEAN      NOT NULL DEFAULT TRUE,
    change_fee            NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (change_fee >= 0)
);

CREATE TABLE refund_policy (
    policy_id                 INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    fare_class_id             INT NOT NULL REFERENCES fare_class(fare_class_id) ON DELETE CASCADE,
    min_hours_before_departure INT NOT NULL CHECK (min_hours_before_departure >= 0),
    refund_percentage         NUMERIC(5,2)  NOT NULL CHECK (refund_percentage BETWEEN 0 AND 100),
    flat_fee                  NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (flat_fee >= 0),
    UNIQUE (fare_class_id, min_hours_before_departure)
);

-- ---------- Flights ---------------------------------------------------------
CREATE TABLE flight (
    flight_id              INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    flight_number          VARCHAR(10) NOT NULL,
    origin_airport_id      INT NOT NULL REFERENCES airport(airport_id),
    destination_airport_id INT NOT NULL REFERENCES airport(airport_id),
    aircraft_id            INT NOT NULL REFERENCES aircraft(aircraft_id),
    created_by             INT NOT NULL REFERENCES admin(user_id),
    last_updated_by        INT REFERENCES staff(user_id),
    scheduled_departure    TIMESTAMPTZ NOT NULL,
    scheduled_arrival      TIMESTAMPTZ NOT NULL,
    actual_departure       TIMESTAMPTZ,
    actual_arrival         TIMESTAMPTZ,
    gate                   VARCHAR(5),
    terminal               VARCHAR(5),
    status                 VARCHAR(12) NOT NULL DEFAULT 'scheduled'
        CHECK (status IN ('scheduled','delayed','boarding','departed','arrived','cancelled')),
    overbooking_percent    NUMERIC(4,1) NOT NULL DEFAULT 0
        CHECK (overbooking_percent BETWEEN 0 AND 20),
    base_fare              NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (base_fare >= 0),  -- see note in README
    CONSTRAINT uq_flight_number_departure UNIQUE (flight_number, scheduled_departure),
    CONSTRAINT ck_flight_airports CHECK (origin_airport_id <> destination_airport_id),      -- BR4
    CONSTRAINT ck_flight_times    CHECK (scheduled_arrival > scheduled_departure),          -- BR4
    CONSTRAINT ck_flight_actuals  CHECK (actual_arrival IS NULL OR actual_departure IS NULL
                                         OR actual_arrival > actual_departure),
    -- an aircraft cannot fly two overlapping (non-cancelled) flights
    CONSTRAINT ex_aircraft_no_overlap EXCLUDE USING gist
        (aircraft_id WITH =, tstzrange(scheduled_departure, scheduled_arrival) WITH &&)
        WHERE (status <> 'cancelled')
);

-- ---------- Bookings, tickets, payments ------------------------------------
CREATE TABLE booking (
    booking_id          INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_reference   VARCHAR(10) NOT NULL UNIQUE
        DEFAULT upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8)),
    booked_by           INT NOT NULL REFERENCES customer(user_id),
    contact_email       VARCHAR(120) NOT NULL,
    contact_phone       VARCHAR(20),
    booking_date        TIMESTAMPTZ NOT NULL DEFAULT now(),
    status              VARCHAR(15) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','partially_paid','fully_paid','cancelled')),
    total_amount        NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),   -- maintained by trigger
    amount_paid         NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),    -- maintained by trigger
    outstanding_amount  NUMERIC(12,2) GENERATED ALWAYS AS (GREATEST(total_amount - amount_paid, 0)) STORED,
    currency_code       CHAR(3) NOT NULL DEFAULT 'PKR'
);

CREATE TABLE ticket (
    ticket_id        INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_id       INT NOT NULL REFERENCES booking(booking_id),
    passenger_id     INT NOT NULL REFERENCES passenger(passenger_id),
    flight_id        INT NOT NULL REFERENCES flight(flight_id),
    fare_class_id    INT NOT NULL REFERENCES fare_class(fare_class_id),
    checked_in_by    INT REFERENCES staff(user_id),
    seat_number      VARCHAR(4),
    fare_amount      NUMERIC(12,2) NOT NULL CHECK (fare_amount >= 0),
    ticket_status    VARCHAR(10) NOT NULL DEFAULT 'active'
        CHECK (ticket_status IN ('active','used','cancelled','refunded')),
    check_in_status  VARCHAR(15) NOT NULL DEFAULT 'not_checked_in'
        CHECK (check_in_status IN ('not_checked_in','checked_in')),
    boarding_status  VARCHAR(15) NOT NULL DEFAULT 'not_boarded'
        CHECK (boarding_status IN ('not_boarded','boarded','denied_boarding')),
    revenue_status   VARCHAR(10) NOT NULL DEFAULT 'advance'
        CHECK (revenue_status IN ('advance','realised')),
    issue_date       TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_ticket_seat UNIQUE (flight_id, seat_number),                       -- BR9 (NULLs allowed)
    CONSTRAINT ck_seat_format CHECK (seat_number IS NULL OR seat_number ~ '^[0-9]{1,2}[A-F]$'),
    CONSTRAINT ck_checkin_staff CHECK (check_in_status = 'not_checked_in' OR checked_in_by IS NOT NULL)
);
-- BR9: one ACTIVE ticket per passenger per flight (partial, so a cancelled ticket can be rebooked)
CREATE UNIQUE INDEX uq_ticket_passenger_flight
    ON ticket (flight_id, passenger_id) WHERE ticket_status IN ('active','used');

CREATE TABLE payment (
    payment_id            INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_id            INT NOT NULL REFERENCES booking(booking_id),
    received_by           INT REFERENCES staff(user_id),
    amount                NUMERIC(12,2) NOT NULL CHECK (amount > 0),
    currency_code         CHAR(3) NOT NULL,                       -- defaulted from booking by trigger
    exchange_rate         NUMERIC(12,6) NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),
    payment_method        VARCHAR(15) NOT NULL
        CHECK (payment_method IN ('credit_card','wire','bank_transfer','cash')),
    transaction_reference VARCHAR(60) UNIQUE,
    payment_status        VARCHAR(10) NOT NULL DEFAULT 'completed'
        CHECK (payment_status IN ('pending','completed','failed','cancelled')),
    installment_number    INT NOT NULL DEFAULT 1 CHECK (installment_number >= 1),
    payment_date          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE baggage (
    baggage_id   INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ticket_id    INT NOT NULL REFERENCES ticket(ticket_id),
    handled_by   INT REFERENCES staff(user_id),
    tag_number   VARCHAR(20) NOT NULL UNIQUE,
    weight_kg    NUMERIC(5,1) NOT NULL CHECK (weight_kg > 0 AND weight_kg <= 60),
    baggage_type VARCHAR(10) NOT NULL DEFAULT 'checked'
        CHECK (baggage_type IN ('checked','cabin','special')),
    status       VARCHAR(12) NOT NULL DEFAULT 'checked_in'
        CHECK (status IN ('checked_in','loaded','arrived','collected','lost')),
    excess_fee   NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (excess_fee >= 0)
);

-- ---------- Crew roster -----------------------------------------------------
CREATE TABLE flight_crew (
    flight_id   INT NOT NULL REFERENCES flight(flight_id) ON DELETE CASCADE,
    crew_id     INT NOT NULL REFERENCES crew(user_id),
    assigned_by INT NOT NULL REFERENCES admin(user_id),               -- BR19
    duty_role   VARCHAR(15) NOT NULL
        CHECK (duty_role IN ('captain','first_officer','purser','cabin_crew')),
    report_time TIMESTAMPTZ,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (flight_id, crew_id)
);

-- ---------- Refunds ---------------------------------------------------------
CREATE TABLE refund (
    refund_id            INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ticket_id            INT NOT NULL REFERENCES ticket(ticket_id),
    payment_id           INT NOT NULL REFERENCES payment(payment_id),
    requested_by         INT NOT NULL REFERENCES customer(user_id),
    processed_by_staff   INT REFERENCES staff(user_id),
    processed_by_admin   INT REFERENCES admin(user_id),
    refund_type          VARCHAR(20) NOT NULL
        CHECK (refund_type IN ('voluntary','flight_cancelled','flight_delayed','duplicate_payment')),
    reason               TEXT,
    original_amount      NUMERIC(12,2) NOT NULL CHECK (original_amount >= 0),
    cancellation_fee     NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (cancellation_fee >= 0),
    refund_amount        NUMERIC(12,2) NOT NULL CHECK (refund_amount >= 0),
    status               VARCHAR(10) NOT NULL DEFAULT 'requested'
        CHECK (status IN ('requested','approved','rejected','processed')),
    rejection_reason     TEXT,
    requested_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    processed_at         TIMESTAMPTZ,
    CONSTRAINT ck_refund_one_processor CHECK (processed_by_staff IS NULL OR processed_by_admin IS NULL), -- BR15
    CONSTRAINT ck_refund_amount        CHECK (refund_amount <= original_amount),                         -- BR15
    CONSTRAINT ck_refund_rejection     CHECK (status <> 'rejected' OR rejection_reason IS NOT NULL)      -- BR15
);
-- only one open/finished refund per ticket (duplicate-payment refunds are about a payment, not the ticket)
CREATE UNIQUE INDEX uq_refund_one_per_ticket
    ON refund (ticket_id)
    WHERE status IN ('requested','approved','processed') AND refund_type <> 'duplicate_payment';

-- ---------- Loyalty ---------------------------------------------------------
CREATE TABLE loyalty_account (
    loyalty_id    INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    passenger_id  INT NOT NULL UNIQUE REFERENCES passenger(passenger_id),   -- BR20: at most one
    tier          VARCHAR(10) NOT NULL DEFAULT 'bronze'
        CHECK (tier IN ('bronze','silver','gold','platinum')),
    miles_balance INT NOT NULL DEFAULT 0 CHECK (miles_balance >= 0),        -- maintained by trigger
    join_date     DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE TABLE loyalty_transaction (
    transaction_id   INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    loyalty_id       INT NOT NULL REFERENCES loyalty_account(loyalty_id),
    ticket_id        INT REFERENCES ticket(ticket_id),
    miles_change     INT NOT NULL CHECK (miles_change <> 0),
    transaction_date TIMESTAMPTZ NOT NULL DEFAULT now(),
    reason           VARCHAR(120) NOT NULL
);

-- ---------- Maintenance and operations -------------------------------------
CREATE TABLE maintenance_record (
    maintenance_id   INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    aircraft_id      INT NOT NULL REFERENCES aircraft(aircraft_id),
    maintenance_type VARCHAR(12) NOT NULL
        CHECK (maintenance_type IN ('routine','inspection','repair','overhaul')),
    start_date       DATE NOT NULL,
    end_date         DATE,
    description      TEXT,
    performed_by     VARCHAR(100),
    cost             NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (cost >= 0),    -- see note in README
    CONSTRAINT ck_maint_dates CHECK (end_date IS NULL OR end_date >= start_date)
);

CREATE TABLE special_request (
    request_id   INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ticket_id    INT NOT NULL REFERENCES ticket(ticket_id) ON DELETE CASCADE,
    request_type VARCHAR(25) NOT NULL
        CHECK (request_type IN ('wheelchair','special_meal','extra_legroom','unaccompanied_minor','other')),
    notes        TEXT
);

CREATE TABLE flight_delay (
    delay_id      INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    flight_id     INT NOT NULL REFERENCES flight(flight_id),
    reported_by   INT NOT NULL REFERENCES staff(user_id),
    delay_minutes INT NOT NULL CHECK (delay_minutes > 0),
    reason        VARCHAR(200) NOT NULL,
    reported_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE passenger_assistance (
    assistance_id   INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ticket_id       INT NOT NULL REFERENCES ticket(ticket_id),
    delay_id        INT REFERENCES flight_delay(delay_id),
    issued_by       INT NOT NULL REFERENCES staff(user_id),
    assistance_type VARCHAR(10) NOT NULL
        CHECK (assistance_type IN ('meal','hotel','transport','voucher')),
    issued_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    cost            NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (cost >= 0)
);

-- ---------- Indexes for common lookups -------------------------------------
CREATE INDEX idx_flight_route    ON flight (origin_airport_id, destination_airport_id, scheduled_departure);
CREATE INDEX idx_ticket_booking  ON ticket (booking_id);
CREATE INDEX idx_ticket_passenger ON ticket (passenger_id);
CREATE INDEX idx_payment_booking ON payment (booking_id);
CREATE INDEX idx_refund_status   ON refund (status);
CREATE INDEX idx_baggage_ticket  ON baggage (ticket_id);
CREATE INDEX idx_booking_owner   ON booking (booked_by);
CREATE INDEX idx_passenger_saved ON passenger (saved_by_customer_id);

-- ============================================================================
-- 2. TRIGGER FUNCTIONS AND TRIGGERS
-- ============================================================================

-- ---- T1. Role subtypes: a row may only exist in the table matching user_role (BR1)
CREATE OR REPLACE FUNCTION fn_check_subtype_role() RETURNS trigger AS $$
DECLARE v_role TEXT;
BEGIN
    SELECT user_role INTO v_role FROM user_account WHERE user_id = NEW.user_id;
    IF v_role IS DISTINCT FROM TG_ARGV[0] THEN
        RAISE EXCEPTION 'User % has role %, so it cannot be added to %', NEW.user_id, v_role, TG_TABLE_NAME;
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_customer_role BEFORE INSERT OR UPDATE OF user_id ON customer
    FOR EACH ROW EXECUTE FUNCTION fn_check_subtype_role('customer');
CREATE TRIGGER trg_admin_role BEFORE INSERT OR UPDATE OF user_id ON admin
    FOR EACH ROW EXECUTE FUNCTION fn_check_subtype_role('admin');
CREATE TRIGGER trg_staff_role BEFORE INSERT OR UPDATE OF user_id ON staff
    FOR EACH ROW EXECUTE FUNCTION fn_check_subtype_role('staff');
CREATE TRIGGER trg_crew_role BEFORE INSERT OR UPDATE OF user_id ON crew
    FOR EACH ROW EXECUTE FUNCTION fn_check_subtype_role('crew');

CREATE OR REPLACE FUNCTION fn_lock_user_role() RETURNS trigger AS $$
BEGIN
    IF NEW.user_role <> OLD.user_role THEN
        RAISE EXCEPTION 'A user''s role cannot be changed once the account is created';
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_user_role_locked BEFORE UPDATE OF user_role ON user_account
    FOR EACH ROW EXECUTE FUNCTION fn_lock_user_role();

-- ---- Helper: recompute booking totals and status from tickets, payments, refunds
CREATE OR REPLACE FUNCTION fn_refresh_booking(p_booking_id INT) RETURNS VOID AS $$
DECLARE
    v_total NUMERIC; v_paid NUMERIC; v_live INT; v_all INT; v_status TEXT;
BEGIN
    SELECT COALESCE(SUM(fare_amount) FILTER (WHERE ticket_status IN ('active','used')), 0),
           COUNT(*) FILTER (WHERE ticket_status IN ('active','used')),
           COUNT(*)
      INTO v_total, v_live, v_all
      FROM ticket WHERE booking_id = p_booking_id;

    SELECT COALESCE(SUM(amount * exchange_rate), 0) INTO v_paid
      FROM payment WHERE booking_id = p_booking_id AND payment_status = 'completed';

    v_paid := v_paid - COALESCE((
        SELECT SUM(r.refund_amount)
          FROM refund r JOIN payment p ON p.payment_id = r.payment_id
         WHERE p.booking_id = p_booking_id AND r.status = 'processed'), 0);
    v_paid := GREATEST(v_paid, 0);

    IF v_live = 0 AND v_all > 0 THEN v_status := 'cancelled';
    ELSIF v_total > 0 AND v_paid >= v_total THEN v_status := 'fully_paid';
    ELSIF v_paid > 0 THEN v_status := 'partially_paid';
    ELSE v_status := 'pending';
    END IF;

    UPDATE booking
       SET total_amount = v_total, amount_paid = v_paid, status = v_status
     WHERE booking_id = p_booking_id;
END $$ LANGUAGE plpgsql;

-- ---- T2. Flight rules: maintenance clash (BR7), retired aircraft, minimum crew (BR18), final states
CREATE OR REPLACE FUNCTION fn_flight_validate() RETURNS trigger AS $$
DECLARE v_ac_status TEXT; v_crew INT; v_min INT;
BEGIN
    IF TG_OP = 'UPDATE' AND OLD.status IN ('cancelled','arrived') AND NEW.status <> OLD.status THEN
        RAISE EXCEPTION 'Flight % is % and its status can no longer change', OLD.flight_number, OLD.status;
    END IF;

    IF NEW.status <> 'cancelled'
       AND (TG_OP = 'INSERT'
            OR NEW.aircraft_id <> OLD.aircraft_id
            OR NEW.scheduled_departure <> OLD.scheduled_departure
            OR NEW.scheduled_arrival   <> OLD.scheduled_arrival) THEN

        SELECT status INTO v_ac_status FROM aircraft WHERE aircraft_id = NEW.aircraft_id;
        IF v_ac_status = 'retired' THEN
            RAISE EXCEPTION 'Aircraft % is retired and cannot be assigned to flights', NEW.aircraft_id;
        END IF;

        IF EXISTS (SELECT 1 FROM maintenance_record m
                    WHERE m.aircraft_id = NEW.aircraft_id
                      AND daterange(m.start_date, m.end_date, '[]')
                          && daterange(NEW.scheduled_departure::date, NEW.scheduled_arrival::date, '[]')) THEN
            RAISE EXCEPTION 'Aircraft % is under maintenance during this flight', NEW.aircraft_id;
        END IF;
    END IF;

    IF TG_OP = 'UPDATE' AND NEW.status IN ('boarding','departed') AND OLD.status IS DISTINCT FROM NEW.status THEN
        SELECT COUNT(*) INTO v_crew FROM flight_crew WHERE flight_id = NEW.flight_id;
        SELECT ty.min_crew_required INTO v_min
          FROM aircraft a JOIN aircraft_type ty ON ty.type_id = a.type_id
         WHERE a.aircraft_id = NEW.aircraft_id;
        IF v_crew < v_min THEN
            RAISE EXCEPTION 'Flight % has % crew assigned but needs at least %', NEW.flight_number, v_crew, v_min;
        END IF;
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_flight_validate BEFORE INSERT OR UPDATE ON flight
    FOR EACH ROW EXECUTE FUNCTION fn_flight_validate();

-- ---- T3. Flight status changes: auto-refund on cancellation, realise revenue + miles on arrival
CREATE OR REPLACE FUNCTION fn_flight_status_change() RETURNS trigger AS $$
BEGIN
    IF NEW.status = OLD.status THEN RETURN NEW; END IF;

    IF NEW.status = 'cancelled' THEN
        -- BR14: automatic refunds for airline-caused cancellation, no processor
        INSERT INTO refund (ticket_id, payment_id, requested_by, refund_type, reason, status, processed_at)
        SELECT t.ticket_id, p.payment_id, b.booked_by, 'flight_cancelled',
               'Flight ' || NEW.flight_number || ' cancelled by the airline', 'processed', now()
          FROM ticket t
          JOIN booking b ON b.booking_id = t.booking_id
          JOIN LATERAL (SELECT payment_id FROM payment
                         WHERE booking_id = t.booking_id AND payment_status = 'completed'
                         ORDER BY payment_date DESC LIMIT 1) p ON TRUE
         WHERE t.flight_id = NEW.flight_id AND t.ticket_status = 'active'
        ON CONFLICT DO NOTHING;

        -- tickets with nothing paid (or an already-open refund) are simply cancelled
        UPDATE ticket SET ticket_status = 'cancelled'
         WHERE flight_id = NEW.flight_id AND ticket_status = 'active';

    ELSIF NEW.status = 'arrived' THEN
        -- interview: advance bookings become realised sales once the flight is flown
        UPDATE ticket SET revenue_status = 'realised', ticket_status = 'used'
         WHERE flight_id = NEW.flight_id AND ticket_status = 'active'
           AND boarding_status <> 'denied_boarding';

        INSERT INTO loyalty_transaction (loyalty_id, ticket_id, miles_change, reason)
        SELECT la.loyalty_id, t.ticket_id, GREATEST(round(t.fare_amount / 10)::INT, 1),
               'Miles earned on flight ' || NEW.flight_number
          FROM ticket t JOIN loyalty_account la ON la.passenger_id = t.passenger_id
         WHERE t.flight_id = NEW.flight_id AND t.ticket_status = 'used' AND t.boarding_status = 'boarded';
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_flight_status_change AFTER UPDATE OF status ON flight
    FOR EACH ROW EXECUTE FUNCTION fn_flight_status_change();

-- ---- T4. Ticket insert: availability, overbooking limit, passport validity (BR11), fare price
CREATE OR REPLACE FUNCTION fn_ticket_validate() RETURNS trigger AS $$
DECLARE
    v_flight flight%ROWTYPE; v_cap INT; v_sold INT; v_pass_exp DATE;
    v_mult NUMERIC; v_bstatus TEXT;
BEGIN
    SELECT * INTO v_flight FROM flight WHERE flight_id = NEW.flight_id FOR UPDATE;  -- serialise concurrent bookings
    IF v_flight.status IN ('cancelled','departed','arrived') OR v_flight.scheduled_departure <= now() THEN
        RAISE EXCEPTION 'Flight % is not open for booking', v_flight.flight_number;
    END IF;

    SELECT status INTO v_bstatus FROM booking WHERE booking_id = NEW.booking_id;
    IF v_bstatus = 'cancelled' THEN
        RAISE EXCEPTION 'Cannot add tickets to a cancelled booking';
    END IF;

    SELECT passport_expiry INTO v_pass_exp FROM passenger WHERE passenger_id = NEW.passenger_id;
    IF v_pass_exp < v_flight.scheduled_departure::date THEN
        RAISE EXCEPTION 'Passport expires (%) before the flight date', v_pass_exp;
    END IF;

    SELECT ty.total_seats INTO v_cap
      FROM aircraft a JOIN aircraft_type ty ON ty.type_id = a.type_id
     WHERE a.aircraft_id = v_flight.aircraft_id;
    SELECT COUNT(*) INTO v_sold FROM ticket
     WHERE flight_id = NEW.flight_id AND ticket_status IN ('active','used');
    IF v_sold + 1 > floor(v_cap * (1 + v_flight.overbooking_percent / 100.0)) THEN
        RAISE EXCEPTION 'Flight % is sold out (including permitted overbooking)', v_flight.flight_number;
    END IF;

    IF NEW.fare_amount IS NULL THEN
        SELECT base_price_multiplier INTO v_mult FROM fare_class WHERE fare_class_id = NEW.fare_class_id;
        NEW.fare_amount := round(v_flight.base_fare * v_mult, 2);
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_ticket_validate BEFORE INSERT ON ticket
    FOR EACH ROW EXECUTE FUNCTION fn_ticket_validate();

-- ---- T5. Ticket update: check-in rules (BR16), seat release, immutable keys
CREATE OR REPLACE FUNCTION fn_ticket_update() RETURNS trigger AS $$
DECLARE v_bstatus TEXT; v_fstatus TEXT;
BEGIN
    IF NEW.booking_id <> OLD.booking_id OR NEW.passenger_id <> OLD.passenger_id OR NEW.flight_id <> OLD.flight_id THEN
        RAISE EXCEPTION 'A ticket''s booking, passenger and flight cannot be changed; cancel and rebook instead';
    END IF;

    IF NEW.ticket_status IN ('cancelled','refunded') THEN
        NEW.seat_number := NULL;          -- release the seat for resale
    END IF;

    IF NEW.check_in_status = 'checked_in' AND OLD.check_in_status <> 'checked_in' THEN
        IF NEW.ticket_status <> 'active' THEN
            RAISE EXCEPTION 'Check-in is only allowed for active tickets';
        END IF;
        IF NEW.checked_in_by IS NULL THEN
            RAISE EXCEPTION 'Only airport staff can check passengers in';
        END IF;
        IF NEW.seat_number IS NULL THEN
            RAISE EXCEPTION 'A seat must be assigned at check-in';
        END IF;
        SELECT status INTO v_bstatus FROM booking WHERE booking_id = NEW.booking_id;
        IF v_bstatus <> 'fully_paid' THEN
            RAISE EXCEPTION 'Booking is % - it must be fully paid before check-in', v_bstatus;
        END IF;
        SELECT status INTO v_fstatus FROM flight WHERE flight_id = NEW.flight_id;
        IF v_fstatus NOT IN ('scheduled','delayed','boarding') THEN
            RAISE EXCEPTION 'Flight is % - check-in is closed', v_fstatus;
        END IF;
    END IF;

    IF NEW.boarding_status = 'boarded' AND NEW.check_in_status <> 'checked_in' THEN
        RAISE EXCEPTION 'Passenger must be checked in before boarding';
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_ticket_update BEFORE UPDATE ON ticket
    FOR EACH ROW EXECUTE FUNCTION fn_ticket_update();

-- ---- T6. Keep booking totals/status in sync with tickets
CREATE OR REPLACE FUNCTION fn_ticket_after() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        PERFORM fn_refresh_booking(OLD.booking_id);
    ELSE
        PERFORM fn_refresh_booking(NEW.booking_id);
    END IF;
    RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_ticket_after AFTER INSERT OR DELETE OR UPDATE OF fare_amount, ticket_status ON ticket
    FOR EACH ROW EXECUTE FUNCTION fn_ticket_after();

-- ---- T7. Payments: validation, installments, failed payments cancelled on repayment
CREATE OR REPLACE FUNCTION fn_payment_validate() RETURNS trigger AS $$
DECLARE v_b booking%ROWTYPE;
BEGIN
    SELECT * INTO v_b FROM booking WHERE booking_id = NEW.booking_id FOR UPDATE;
    IF v_b.status = 'cancelled' THEN
        RAISE EXCEPTION 'Booking % is cancelled; payments are not accepted', v_b.booking_reference;
    END IF;
    IF NEW.currency_code IS NULL THEN NEW.currency_code := v_b.currency_code; END IF;
    IF NEW.payment_status = 'completed'
       AND NEW.amount * NEW.exchange_rate > v_b.outstanding_amount + 0.005 THEN
        RAISE EXCEPTION 'Payment of % exceeds the outstanding amount of %',
                        NEW.amount * NEW.exchange_rate, v_b.outstanding_amount;
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_payment_validate BEFORE INSERT ON payment
    FOR EACH ROW EXECUTE FUNCTION fn_payment_validate();

CREATE OR REPLACE FUNCTION fn_payment_after() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'INSERT' AND NEW.payment_status = 'completed' THEN
        -- interview: failed payments are cancelled when a repayment is made
        UPDATE payment SET payment_status = 'cancelled'
         WHERE booking_id = NEW.booking_id AND payment_status = 'failed'
           AND payment_id <> NEW.payment_id;
    END IF;
    PERFORM fn_refresh_booking(NEW.booking_id);
    RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_payment_after AFTER INSERT OR UPDATE OF payment_status, amount ON payment
    FOR EACH ROW EXECUTE FUNCTION fn_payment_after();

-- ---- T8. Refund rules and amount calculation (BR13, BR14, BR15)
CREATE OR REPLACE FUNCTION fn_refund_validate() RETURNS trigger AS $$
DECLARE
    v_t ticket%ROWTYPE; v_b booking%ROWTYPE; v_pay payment%ROWTYPE; v_fc fare_class%ROWTYPE;
    v_pol refund_policy%ROWTYPE; v_dep TIMESTAMPTZ; v_hours NUMERIC;
BEGIN
    SELECT * INTO v_t   FROM ticket  WHERE ticket_id  = NEW.ticket_id;
    SELECT * INTO v_b   FROM booking WHERE booking_id = v_t.booking_id;
    SELECT * INTO v_pay FROM payment WHERE payment_id = NEW.payment_id;
    SELECT * INTO v_fc  FROM fare_class WHERE fare_class_id = v_t.fare_class_id;

    IF v_pay.booking_id <> v_t.booking_id THEN
        RAISE EXCEPTION 'Payment % does not belong to the booking of ticket %', NEW.payment_id, NEW.ticket_id;
    END IF;
    IF v_pay.payment_status <> 'completed' THEN
        RAISE EXCEPTION 'Only completed payments can be refunded';
    END IF;
    IF v_b.booked_by <> NEW.requested_by THEN
        RAISE EXCEPTION 'Only the customer who made the booking can request this refund';
    END IF;
    IF NEW.status <> 'requested' AND NEW.refund_type <> 'flight_cancelled' THEN
        RAISE EXCEPTION 'New refunds must start in the requested state';
    END IF;

    IF NEW.refund_type = 'duplicate_payment' THEN
        NEW.original_amount := v_pay.amount * v_pay.exchange_rate;
        NEW.refund_amount   := NEW.original_amount;
        NEW.cancellation_fee := 0;
    ELSE
        IF v_t.ticket_status <> 'active' THEN
            RAISE EXCEPTION 'Only active tickets can be refunded (ticket is %)', v_t.ticket_status;
        END IF;
        NEW.original_amount := v_t.fare_amount;

        IF NEW.refund_type = 'voluntary' THEN
            IF NOT v_fc.is_refundable THEN
                RAISE EXCEPTION 'Fare class % is non-refundable for voluntary cancellations', v_fc.name;
            END IF;
            SELECT scheduled_departure INTO v_dep FROM flight WHERE flight_id = v_t.flight_id;
            v_hours := EXTRACT(EPOCH FROM (v_dep - now())) / 3600;
            IF v_hours <= 0 THEN
                RAISE EXCEPTION 'The flight has already departed';
            END IF;
            SELECT * INTO v_pol FROM refund_policy
             WHERE fare_class_id = v_t.fare_class_id AND min_hours_before_departure <= v_hours
             ORDER BY min_hours_before_departure DESC LIMIT 1;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'No refund policy tier applies % hours before departure', round(v_hours, 1);
            END IF;
            NEW.refund_amount := GREATEST(round(NEW.original_amount * v_pol.refund_percentage / 100 - v_pol.flat_fee, 2), 0);
            NEW.cancellation_fee := NEW.original_amount - NEW.refund_amount;
        ELSE                                   -- airline-caused: full refund
            NEW.refund_amount := NEW.original_amount;
            NEW.cancellation_fee := 0;
        END IF;
    END IF;

    IF NEW.status = 'processed' AND NEW.processed_at IS NULL THEN NEW.processed_at := now(); END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_refund_validate BEFORE INSERT ON refund
    FOR EACH ROW EXECUTE FUNCTION fn_refund_validate();

CREATE OR REPLACE FUNCTION fn_refund_guard() RETURNS trigger AS $$
BEGIN
    IF OLD.status IN ('processed','rejected') AND NEW.status <> OLD.status THEN
        RAISE EXCEPTION 'Refund % is already % and cannot change', OLD.refund_id, OLD.status;
    END IF;
    IF NEW.status IN ('approved','processed','rejected') AND NEW.refund_type <> 'flight_cancelled'
       AND NEW.processed_by_staff IS NULL AND NEW.processed_by_admin IS NULL THEN
        RAISE EXCEPTION 'A staff member or admin must be recorded when a refund is %', NEW.status;
    END IF;
    IF NEW.status IN ('processed','rejected') AND NEW.processed_at IS NULL THEN
        NEW.processed_at := now();
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_refund_guard BEFORE UPDATE ON refund
    FOR EACH ROW EXECUTE FUNCTION fn_refund_guard();

CREATE OR REPLACE FUNCTION fn_refund_after() RETURNS trigger AS $$
DECLARE v_booking INT;
BEGIN
    IF NEW.status = 'processed' AND (TG_OP = 'INSERT' OR OLD.status <> 'processed') THEN
        IF NEW.refund_type <> 'duplicate_payment' THEN
            UPDATE ticket SET ticket_status = 'refunded' WHERE ticket_id = NEW.ticket_id;
        END IF;
        SELECT booking_id INTO v_booking FROM payment WHERE payment_id = NEW.payment_id;
        PERFORM fn_refresh_booking(v_booking);
    END IF;
    RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_refund_after AFTER INSERT OR UPDATE OF status ON refund
    FOR EACH ROW EXECUTE FUNCTION fn_refund_after();

-- ---- T9. Baggage: staff only, checked-in tickets only, excess fee (BR16, BR17)
CREATE OR REPLACE FUNCTION fn_baggage_validate() RETURNS trigger AS $$
DECLARE
    v_t ticket%ROWTYPE; v_allow NUMERIC; v_other NUMERIC;
    c_rate CONSTANT NUMERIC := 10.00;      -- excess fee per kg
BEGIN
    SELECT * INTO v_t FROM ticket WHERE ticket_id = NEW.ticket_id;
    IF v_t.ticket_status <> 'active' OR v_t.check_in_status <> 'checked_in' THEN
        RAISE EXCEPTION 'Baggage can only be accepted for checked-in, active tickets';
    END IF;
    IF NEW.handled_by IS NULL THEN
        RAISE EXCEPTION 'Baggage must be handled by a staff member';
    END IF;

    IF NEW.baggage_type = 'cabin' THEN
        NEW.excess_fee := 0;
    ELSE
        SELECT baggage_allowance_kg INTO v_allow FROM fare_class WHERE fare_class_id = v_t.fare_class_id;
        SELECT COALESCE(SUM(weight_kg), 0) INTO v_other FROM baggage
         WHERE ticket_id = NEW.ticket_id AND baggage_type <> 'cabin'
           AND baggage_id IS DISTINCT FROM NEW.baggage_id;
        NEW.excess_fee := (GREATEST(v_other + NEW.weight_kg - v_allow, 0)
                         - GREATEST(v_other - v_allow, 0)) * c_rate;
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_baggage_validate BEFORE INSERT OR UPDATE OF weight_kg, baggage_type ON baggage
    FOR EACH ROW EXECUTE FUNCTION fn_baggage_validate();

-- ---- T10. Crew assignment: licence, availability, no overlaps (BR18)
CREATE OR REPLACE FUNCTION fn_flight_crew_validate() RETURNS trigger AS $$
DECLARE v_f flight%ROWTYPE; v_c crew%ROWTYPE;
BEGIN
    SELECT * INTO v_f FROM flight WHERE flight_id = NEW.flight_id;
    SELECT * INTO v_c FROM crew   WHERE user_id   = NEW.crew_id;

    IF v_f.status IN ('cancelled','departed','arrived') THEN
        RAISE EXCEPTION 'Cannot assign crew to a % flight', v_f.status;
    END IF;
    IF v_c.status <> 'active' THEN
        RAISE EXCEPTION 'Crew member % is % and cannot be assigned', NEW.crew_id, v_c.status;
    END IF;
    IF v_c.license_expiry < v_f.scheduled_arrival::date THEN
        RAISE EXCEPTION 'Crew licence expires (%) before the flight ends', v_c.license_expiry;
    END IF;
    IF EXISTS (SELECT 1 FROM flight_crew fc JOIN flight f ON f.flight_id = fc.flight_id
                WHERE fc.crew_id = NEW.crew_id AND fc.flight_id <> NEW.flight_id
                  AND f.status <> 'cancelled'
                  AND tstzrange(f.scheduled_departure, f.scheduled_arrival)
                      && tstzrange(v_f.scheduled_departure, v_f.scheduled_arrival)) THEN
        RAISE EXCEPTION 'Crew member % is already assigned to an overlapping flight', NEW.crew_id;
    END IF;
    IF NEW.report_time IS NULL THEN
        NEW.report_time := v_f.scheduled_departure - INTERVAL '2 hours';
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_flight_crew_validate BEFORE INSERT OR UPDATE ON flight_crew
    FOR EACH ROW EXECUTE FUNCTION fn_flight_crew_validate();

-- ---- T11. Loyalty ledger: balance = sum of ledger, ledger is append-only (BR20)
CREATE OR REPLACE FUNCTION fn_loyalty_apply() RETURNS trigger AS $$
BEGIN
    UPDATE loyalty_account
       SET miles_balance = miles_balance + NEW.miles_change,
           tier = CASE WHEN miles_balance + NEW.miles_change >= 100000 THEN 'platinum'
                       WHEN miles_balance + NEW.miles_change >=  50000 THEN 'gold'
                       WHEN miles_balance + NEW.miles_change >=  20000 THEN 'silver'
                       ELSE 'bronze' END
     WHERE loyalty_id = NEW.loyalty_id;
    RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_loyalty_apply AFTER INSERT ON loyalty_transaction
    FOR EACH ROW EXECUTE FUNCTION fn_loyalty_apply();

CREATE OR REPLACE FUNCTION fn_ledger_immutable() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'Loyalty transactions are a ledger and cannot be changed or deleted; add a correcting entry instead';
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_loyalty_ledger_immutable BEFORE UPDATE OR DELETE ON loyalty_transaction
    FOR EACH ROW EXECUTE FUNCTION fn_ledger_immutable();

-- ---- T12. Maintenance cannot collide with scheduled flights (BR7)
CREATE OR REPLACE FUNCTION fn_maintenance_validate() RETURNS trigger AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM flight f
                WHERE f.aircraft_id = NEW.aircraft_id
                  AND f.status IN ('scheduled','delayed','boarding')
                  AND daterange(NEW.start_date, NEW.end_date, '[]')
                      && daterange(f.scheduled_departure::date, f.scheduled_arrival::date, '[]')) THEN
        RAISE EXCEPTION 'Aircraft % has scheduled flights in this maintenance window; reassign them first', NEW.aircraft_id;
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_maintenance_validate BEFORE INSERT OR UPDATE ON maintenance_record
    FOR EACH ROW EXECUTE FUNCTION fn_maintenance_validate();

CREATE OR REPLACE FUNCTION fn_maintenance_after() RETURNS trigger AS $$
BEGIN
    IF NEW.end_date IS NOT NULL THEN
        UPDATE aircraft
           SET last_maintenance_date = GREATEST(COALESCE(last_maintenance_date, NEW.end_date), NEW.end_date)
         WHERE aircraft_id = NEW.aircraft_id;
    END IF;
    RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_maintenance_after AFTER INSERT OR UPDATE ON maintenance_record
    FOR EACH ROW EXECUTE FUNCTION fn_maintenance_after();

-- ---- T13. A reported delay marks the flight as delayed
CREATE OR REPLACE FUNCTION fn_delay_after() RETURNS trigger AS $$
BEGIN
    UPDATE flight SET status = 'delayed', last_updated_by = NEW.reported_by
     WHERE flight_id = NEW.flight_id AND status = 'scheduled';
    RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_delay_after AFTER INSERT ON flight_delay
    FOR EACH ROW EXECUTE FUNCTION fn_delay_after();

-- ============================================================================
-- 3. STORED PROCEDURES AND FUNCTIONS (called by the application)
--    Procedures return generated ids through INOUT parameters:
--      CALL sp_create_booking(5, 'a@b.com', '0300...', 'PKR', NULL);
-- ============================================================================

CREATE OR REPLACE PROCEDURE sp_register_customer(
    p_username VARCHAR, p_password_hash VARCHAR, p_first VARCHAR, p_last VARCHAR,
    p_email VARCHAR, p_phone VARCHAR, INOUT p_user_id INT DEFAULT NULL)
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO user_account (username, password_hash, first_name, last_name, email, phone, user_role)
    VALUES (p_username, p_password_hash, p_first, p_last, p_email, p_phone, 'customer')
    RETURNING user_id INTO p_user_id;
    INSERT INTO customer (user_id) VALUES (p_user_id);
END $$;

CREATE OR REPLACE PROCEDURE sp_create_booking(
    p_customer_id INT, p_email VARCHAR, p_phone VARCHAR, p_currency CHAR(3),
    INOUT p_booking_id INT DEFAULT NULL)
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO booking (booked_by, contact_email, contact_phone, currency_code)
    VALUES (p_customer_id, p_email, p_phone, COALESCE(p_currency, 'PKR'))
    RETURNING booking_id INTO p_booking_id;
END $$;

CREATE OR REPLACE PROCEDURE sp_add_ticket(
    p_booking_id INT, p_passenger_id INT, p_flight_id INT, p_fare_class_id INT,
    INOUT p_ticket_id INT DEFAULT NULL)
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO ticket (booking_id, passenger_id, flight_id, fare_class_id)
    VALUES (p_booking_id, p_passenger_id, p_flight_id, p_fare_class_id)
    RETURNING ticket_id INTO p_ticket_id;
EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'This passenger already holds an active ticket on this flight';
END $$;

CREATE OR REPLACE PROCEDURE sp_make_payment(
    p_booking_id INT, p_amount NUMERIC, p_method VARCHAR, p_txn_ref VARCHAR,
    p_status VARCHAR, p_staff_id INT, INOUT p_payment_id INT DEFAULT NULL)
LANGUAGE plpgsql AS $$
DECLARE v_inst INT;
BEGIN
    SELECT COUNT(*) + 1 INTO v_inst FROM payment
     WHERE booking_id = p_booking_id AND payment_status = 'completed';
    INSERT INTO payment (booking_id, amount, payment_method, transaction_reference,
                         payment_status, received_by, installment_number)
    VALUES (p_booking_id, p_amount, p_method, p_txn_ref,
            COALESCE(p_status, 'completed'), p_staff_id, v_inst)
    RETURNING payment_id INTO p_payment_id;
END $$;

CREATE OR REPLACE PROCEDURE sp_check_in(p_ticket_id INT, p_staff_id INT, p_seat VARCHAR)
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE ticket
       SET check_in_status = 'checked_in', checked_in_by = p_staff_id,
           seat_number = COALESCE(p_seat, seat_number)
     WHERE ticket_id = p_ticket_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Ticket % does not exist', p_ticket_id; END IF;
EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'Seat % is already taken on this flight', p_seat;
END $$;

CREATE OR REPLACE PROCEDURE sp_add_baggage(
    p_ticket_id INT, p_staff_id INT, p_tag VARCHAR, p_weight NUMERIC, p_type VARCHAR,
    INOUT p_baggage_id INT DEFAULT NULL)
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO baggage (ticket_id, handled_by, tag_number, weight_kg, baggage_type)
    VALUES (p_ticket_id, p_staff_id, p_tag, p_weight, COALESCE(p_type, 'checked'))
    RETURNING baggage_id INTO p_baggage_id;
END $$;

CREATE OR REPLACE PROCEDURE sp_request_refund(
    p_ticket_id INT, p_payment_id INT, p_customer_id INT, p_type VARCHAR, p_reason TEXT,
    INOUT p_refund_id INT DEFAULT NULL)
LANGUAGE plpgsql AS $$
BEGIN
    -- amounts are calculated by trg_refund_validate from Refund_Policy
    INSERT INTO refund (ticket_id, payment_id, requested_by, refund_type, reason,
                        original_amount, refund_amount)
    VALUES (p_ticket_id, p_payment_id, p_customer_id, p_type, p_reason, 0, 0)
    RETURNING refund_id INTO p_refund_id;
END $$;

CREATE OR REPLACE PROCEDURE sp_process_refund(
    p_refund_id INT, p_user_id INT, p_approve BOOLEAN, p_rejection_reason TEXT DEFAULT NULL)
LANGUAGE plpgsql AS $$
DECLARE v_role TEXT;
BEGIN
    SELECT user_role INTO v_role FROM user_account WHERE user_id = p_user_id;
    IF v_role NOT IN ('staff','admin') THEN
        RAISE EXCEPTION 'Only staff or admins can process refunds';
    END IF;

    UPDATE refund
       SET status = CASE WHEN p_approve THEN 'processed' ELSE 'rejected' END,
           rejection_reason   = CASE WHEN p_approve THEN NULL ELSE p_rejection_reason END,
           processed_by_staff = CASE WHEN v_role = 'staff' THEN p_user_id END,
           processed_by_admin = CASE WHEN v_role = 'admin' THEN p_user_id END
     WHERE refund_id = p_refund_id AND status = 'requested';
    IF NOT FOUND THEN RAISE EXCEPTION 'Refund % is not awaiting a decision', p_refund_id; END IF;
END $$;

CREATE OR REPLACE PROCEDURE sp_assign_crew(
    p_flight_id INT, p_crew_id INT, p_duty_role VARCHAR, p_admin_id INT)
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO flight_crew (flight_id, crew_id, duty_role, assigned_by)
    VALUES (p_flight_id, p_crew_id, p_duty_role, p_admin_id);
END $$;

CREATE OR REPLACE PROCEDURE sp_cancel_flight(p_flight_id INT, p_staff_id INT DEFAULT NULL)
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE flight SET status = 'cancelled', last_updated_by = p_staff_id
     WHERE flight_id = p_flight_id AND status NOT IN ('departed','arrived','cancelled');
    IF NOT FOUND THEN RAISE EXCEPTION 'Flight % cannot be cancelled in its current state', p_flight_id; END IF;
END $$;

-- Flight search used by the guest/customer search screen
CREATE OR REPLACE FUNCTION fn_search_flights(p_origin VARCHAR, p_dest VARCHAR, p_date DATE)
RETURNS TABLE (flight_id INT, flight_number VARCHAR, scheduled_departure TIMESTAMPTZ,
               scheduled_arrival TIMESTAMPTZ, base_fare NUMERIC, seats_available INT)
LANGUAGE sql STABLE AS $$
    SELECT f.flight_id, f.flight_number, f.scheduled_departure, f.scheduled_arrival, f.base_fare,
           (ty.total_seats - COUNT(t.ticket_id) FILTER (WHERE t.ticket_status IN ('active','used')))::INT
      FROM flight f
      JOIN airport ao ON ao.airport_id = f.origin_airport_id
      JOIN airport ad ON ad.airport_id = f.destination_airport_id
      JOIN aircraft a ON a.aircraft_id = f.aircraft_id
      JOIN aircraft_type ty ON ty.type_id = a.type_id
      LEFT JOIN ticket t ON t.flight_id = f.flight_id
     WHERE ao.iata_code = p_origin AND ad.iata_code = p_dest
       AND f.scheduled_departure::date = p_date
       AND f.status IN ('scheduled','delayed') AND f.scheduled_departure > now()
     GROUP BY f.flight_id, ty.type_id
     ORDER BY f.scheduled_departure;
$$;

-- ============================================================================
-- 4. VIEWS (reporting)
-- ============================================================================

CREATE OR REPLACE VIEW v_flight_load_factor AS
SELECT f.flight_id, f.flight_number, f.scheduled_departure,
       ao.iata_code AS origin, ad.iata_code AS destination,
       ty.total_seats AS capacity,
       COUNT(t.ticket_id) FILTER (WHERE t.ticket_status IN ('active','used')) AS tickets_sold,
       ROUND(100.0 * COUNT(t.ticket_id) FILTER (WHERE t.ticket_status IN ('active','used'))
             / ty.total_seats, 1) AS load_factor_pct
  FROM flight f
  JOIN airport ao ON ao.airport_id = f.origin_airport_id
  JOIN airport ad ON ad.airport_id = f.destination_airport_id
  JOIN aircraft a ON a.aircraft_id = f.aircraft_id
  JOIN aircraft_type ty ON ty.type_id = a.type_id
  LEFT JOIN ticket t ON t.flight_id = f.flight_id
 GROUP BY f.flight_id, ao.airport_id, ad.airport_id, ty.type_id;

CREATE OR REPLACE VIEW v_revenue_summary AS
SELECT f.flight_id, f.flight_number, f.scheduled_departure, f.status AS flight_status,
       COALESCE(SUM(t.fare_amount) FILTER (WHERE t.revenue_status = 'advance'
                AND t.ticket_status = 'active'), 0)  AS advance_revenue,
       COALESCE(SUM(t.fare_amount) FILTER (WHERE t.revenue_status = 'realised'), 0) AS realised_revenue
  FROM flight f LEFT JOIN ticket t ON t.flight_id = f.flight_id
 GROUP BY f.flight_id;

CREATE OR REPLACE VIEW v_pending_refunds AS
SELECT r.refund_id, r.requested_at, r.refund_type, r.reason,
       r.original_amount, r.cancellation_fee, r.refund_amount,
       t.ticket_id, b.booking_reference,
       p.first_name || ' ' || p.last_name AS passenger_name,
       f.flight_number, f.scheduled_departure
  FROM refund r
  JOIN ticket t    ON t.ticket_id    = r.ticket_id
  JOIN booking b   ON b.booking_id   = t.booking_id
  JOIN passenger p ON p.passenger_id = t.passenger_id
  JOIN flight f    ON f.flight_id    = t.flight_id
 WHERE r.status = 'requested'
 ORDER BY r.requested_at;

CREATE OR REPLACE VIEW v_crew_staffing AS
SELECT f.flight_id, f.flight_number, f.scheduled_departure,
       ty.min_crew_required,
       COUNT(fc.crew_id) AS crew_assigned,
       GREATEST(ty.min_crew_required - COUNT(fc.crew_id), 0) AS shortfall
  FROM flight f
  JOIN aircraft a ON a.aircraft_id = f.aircraft_id
  JOIN aircraft_type ty ON ty.type_id = a.type_id
  LEFT JOIN flight_crew fc ON fc.flight_id = f.flight_id
 WHERE f.status NOT IN ('cancelled','arrived')
 GROUP BY f.flight_id, ty.type_id;

-- tickets owed assistance after a long delay (3h+) that has not been issued yet
CREATE OR REPLACE VIEW v_delay_assistance_due AS
SELECT d.delay_id, d.delay_minutes, f.flight_id, f.flight_number,
       t.ticket_id, p.first_name || ' ' || p.last_name AS passenger_name
  FROM flight_delay d
  JOIN flight f    ON f.flight_id = d.flight_id
  JOIN ticket t    ON t.flight_id = f.flight_id AND t.ticket_status = 'active'
  JOIN passenger p ON p.passenger_id = t.passenger_id
 WHERE d.delay_minutes >= 180
   AND NOT EXISTS (SELECT 1 FROM passenger_assistance pa
                    WHERE pa.ticket_id = t.ticket_id AND pa.delay_id = d.delay_id);

CREATE OR REPLACE VIEW v_booking_summary AS
SELECT b.booking_id, b.booking_reference, b.booked_by, b.status, b.currency_code,
       b.total_amount, b.amount_paid, b.outstanding_amount, b.booking_date,
       COUNT(t.ticket_id) FILTER (WHERE t.ticket_status IN ('active','used')) AS live_tickets
  FROM booking b LEFT JOIN ticket t ON t.booking_id = b.booking_id
 GROUP BY b.booking_id;
