-- ============================================================================
-- ARMS: Optional Database Additions (arms_additions.sql)
-- Run after arms_schema.sql without modifying the original schema file.
-- ============================================================================

-- 1. Refund quote preview (repeats tier lookup from fn_refund_validate)
CREATE OR REPLACE FUNCTION fn_refund_quote(p_ticket_id INT)
RETURNS TABLE (
    ticket_id         INT,
    is_refundable     BOOLEAN,
    original_amount   NUMERIC(12,2),
    refund_percentage NUMERIC(5,2),
    flat_fee          NUMERIC(10,2),
    cancellation_fee  NUMERIC(12,2),
    refund_amount     NUMERIC(12,2),
    hours_to_departure NUMERIC(10,1),
    note              TEXT
)
LANGUAGE plpgsql STABLE AS $$
DECLARE
    v_t     ticket%ROWTYPE;
    v_fc    fare_class%ROWTYPE;
    v_pol   refund_policy%ROWTYPE;
    v_dep   TIMESTAMPTZ;
    v_hours NUMERIC;
    v_ref   NUMERIC(12,2);
BEGIN
    SELECT * INTO v_t  FROM ticket     WHERE ticket.ticket_id = p_ticket_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ticket % does not exist', p_ticket_id;
    END IF;

    SELECT * INTO v_fc FROM fare_class WHERE fare_class_id = v_t.fare_class_id;
    SELECT scheduled_departure INTO v_dep FROM flight WHERE flight_id = v_t.flight_id;
    v_hours := ROUND((EXTRACT(EPOCH FROM (v_dep - now())) / 3600)::NUMERIC, 1);

    IF v_t.ticket_status <> 'active' THEN
        RETURN QUERY SELECT v_t.ticket_id, FALSE, v_t.fare_amount, 0.00::NUMERIC(5,2), 0.00::NUMERIC(10,2),
                            v_t.fare_amount, 0.00::NUMERIC(12,2), v_hours,
                            format('Ticket is %s and cannot be refunded', v_t.ticket_status);
        RETURN;
    END IF;

    IF NOT v_fc.is_refundable THEN
        RETURN QUERY SELECT v_t.ticket_id, FALSE, v_t.fare_amount, 0.00::NUMERIC(5,2), 0.00::NUMERIC(10,2),
                            v_t.fare_amount, 0.00::NUMERIC(12,2), v_hours,
                            format('Fare class %s is non-refundable for voluntary cancellations', v_fc.name);
        RETURN;
    END IF;

    IF v_hours <= 0 THEN
        RETURN QUERY SELECT v_t.ticket_id, FALSE, v_t.fare_amount, 0.00::NUMERIC(5,2), 0.00::NUMERIC(10,2),
                            v_t.fare_amount, 0.00::NUMERIC(12,2), v_hours,
                            'The flight has already departed';
        RETURN;
    END IF;

    SELECT * INTO v_pol
      FROM refund_policy
     WHERE fare_class_id = v_t.fare_class_id
       AND min_hours_before_departure <= v_hours
     ORDER BY min_hours_before_departure DESC
     LIMIT 1;

    IF NOT FOUND THEN
        RETURN QUERY SELECT v_t.ticket_id, FALSE, v_t.fare_amount, 0.00::NUMERIC(5,2), 0.00::NUMERIC(10,2),
                            v_t.fare_amount, 0.00::NUMERIC(12,2), v_hours,
                            format('No refund policy tier applies %.1f hours before departure', v_hours);
        RETURN;
    END IF;

    v_ref := GREATEST(ROUND(v_t.fare_amount * v_pol.refund_percentage / 100 - v_pol.flat_fee, 2), 0);
    RETURN QUERY SELECT v_t.ticket_id, TRUE, v_t.fare_amount, v_pol.refund_percentage, v_pol.flat_fee,
                        (v_t.fare_amount - v_ref)::NUMERIC(12,2), v_ref, v_hours,
                        format('%s%% refund (>= %sh tier, flat fee %s)', v_pol.refund_percentage, v_pol.min_hours_before_departure, v_pol.flat_fee);
END $$;

-- 2. Board passenger procedure (trigger enforces check-in first)
CREATE OR REPLACE PROCEDURE sp_board_passenger(p_ticket_id INT, p_staff_id INT)
LANGUAGE plpgsql AS $$
DECLARE v_role TEXT; v_fstatus TEXT;
BEGIN
    SELECT user_role INTO v_role FROM user_account WHERE user_id = p_staff_id;
    IF v_role IS DISTINCT FROM 'staff' THEN
        RAISE EXCEPTION 'Only airport staff can board passengers';
    END IF;

    SELECT f.status INTO v_fstatus
      FROM ticket t JOIN flight f ON f.flight_id = t.flight_id
     WHERE t.ticket_id = p_ticket_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ticket % does not exist', p_ticket_id;
    END IF;
    IF v_fstatus <> 'boarding' THEN
        RAISE EXCEPTION 'Flight is % - boarding is only permitted when flight status is boarding', v_fstatus;
    END IF;

    UPDATE ticket
       SET boarding_status = 'boarded'
     WHERE ticket_id = p_ticket_id AND ticket_status = 'active';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ticket % is not active and cannot be boarded', p_ticket_id;
    END IF;
END $$;

-- 3. Atomic user + subtype creation procedures for Admin Users screen
CREATE OR REPLACE PROCEDURE sp_create_staff_user(
    p_username VARCHAR, p_password_hash VARCHAR, p_first VARCHAR, p_last VARCHAR,
    p_email VARCHAR, p_phone VARCHAR, p_emp_no VARCHAR, p_position VARCHAR, p_airport_id INT,
    INOUT p_user_id INT DEFAULT NULL
)
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO user_account (username, password_hash, first_name, last_name, email, phone, user_role)
    VALUES (p_username, p_password_hash, p_first, p_last, p_email, p_phone, 'staff')
    RETURNING user_id INTO p_user_id;

    INSERT INTO staff (user_id, employee_number, position, airport_id)
    VALUES (p_user_id, p_emp_no, p_position, p_airport_id);
END $$;

CREATE OR REPLACE PROCEDURE sp_create_crew_user(
    p_username VARCHAR, p_password_hash VARCHAR, p_first VARCHAR, p_last VARCHAR,
    p_email VARCHAR, p_phone VARCHAR, p_crew_role VARCHAR, p_license_no VARCHAR,
    p_license_expiry DATE, p_base_airport_id INT,
    INOUT p_user_id INT DEFAULT NULL
)
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO user_account (username, password_hash, first_name, last_name, email, phone, user_role)
    VALUES (p_username, p_password_hash, p_first, p_last, p_email, p_phone, 'crew')
    RETURNING user_id INTO p_user_id;

    INSERT INTO crew (user_id, crew_role, license_number, license_expiry, base_airport_id)
    VALUES (p_user_id, p_crew_role, p_license_no, p_license_expiry, p_base_airport_id);
END $$;

CREATE OR REPLACE PROCEDURE sp_create_admin_user(
    p_username VARCHAR, p_password_hash VARCHAR, p_first VARCHAR, p_last VARCHAR,
    p_email VARCHAR, p_phone VARCHAR, p_emp_no VARCHAR, p_department VARCHAR, p_access_level INT,
    INOUT p_user_id INT DEFAULT NULL
)
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO user_account (username, password_hash, first_name, last_name, email, phone, user_role)
    VALUES (p_username, p_password_hash, p_first, p_last, p_email, p_phone, 'admin')
    RETURNING user_id INTO p_user_id;

    INSERT INTO admin (user_id, employee_number, department, access_level)
    VALUES (p_user_id, p_emp_no, p_department, COALESCE(p_access_level, 1));
END $$;

-- 4. Loyalty enrolment (BR20: at most one loyalty account per passenger)
CREATE OR REPLACE PROCEDURE sp_enroll_loyalty(p_passenger_id INT, INOUT p_loyalty_id INT DEFAULT NULL)
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO loyalty_account (passenger_id)
    VALUES (p_passenger_id)
    RETURNING loyalty_id INTO p_loyalty_id;
EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'Passenger % is already enrolled in the loyalty programme', p_passenger_id;
END $$;

-- 5. Taken seats helper for the check-in seat map
CREATE OR REPLACE FUNCTION fn_available_seats(p_flight_id INT)
RETURNS TABLE (seat_number VARCHAR)
LANGUAGE sql STABLE AS $$
    SELECT seat_number
      FROM ticket
     WHERE flight_id = p_flight_id
       AND ticket_status IN ('active', 'used')
       AND seat_number IS NOT NULL
     ORDER BY seat_number;
$$;

-- 6. Seat rules: layout, fare-class cabin and seat validation (BR9 / Section 5 seat map)
--    Layout convention (identical to the seat map screen): 6 seats per row (A-C | aisle | D-F);
--    First rows come first, then Business, then Economy. Each cabin gets CEIL(seats / 6) rows and
--    the last row of a cabin only has the seats that are left, so aircraft types whose seat counts
--    are not multiples of 6 lose no seats and show no phantom seats.

-- Fare class -> cabin. Convention: names starting with "First" are First, names starting with
-- "Business" are Business, everything else (Economy Saver, Economy Flex, ...) is Economy.
CREATE OR REPLACE FUNCTION fn_fare_cabin(p_fare_class_name TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE
        WHEN lower(btrim(p_fare_class_name)) LIKE 'first%'    THEN 'first'
        WHEN lower(btrim(p_fare_class_name)) LIKE 'business%' THEN 'business'
        ELSE 'economy'
    END;
$$;

-- Cabin of a seat on an aircraft type, or NULL when the seat does not exist on that type.
CREATE OR REPLACE FUNCTION fn_seat_cabin(p_type_id INT, p_seat TEXT)
RETURNS TEXT LANGUAGE plpgsql STABLE AS $$
DECLARE
    ty         aircraft_type%ROWTYPE;
    v_row      INT;
    v_col      INT;
    v_first_r  INT;
    v_biz_r    INT;
    v_econ_r   INT;
BEGIN
    IF p_seat IS NULL OR p_seat !~ '^[0-9]{1,2}[A-F]$' THEN RETURN NULL; END IF;
    SELECT * INTO ty FROM aircraft_type WHERE type_id = p_type_id;
    IF NOT FOUND THEN RETURN NULL; END IF;

    v_row := substring(p_seat FROM '^[0-9]+')::INT;
    v_col := ascii(right(p_seat, 1)) - ascii('A');          -- 0..5
    IF v_row < 1 THEN RETURN NULL; END IF;

    v_first_r := CEIL(ty.first_seats    / 6.0)::INT;
    v_biz_r   := CEIL(ty.business_seats / 6.0)::INT;
    v_econ_r  := CEIL(ty.economy_seats  / 6.0)::INT;

    IF v_row <= v_first_r THEN
        RETURN CASE WHEN (v_row - 1) * 6 + v_col < ty.first_seats THEN 'first' END;
    ELSIF v_row <= v_first_r + v_biz_r THEN
        RETURN CASE WHEN (v_row - v_first_r - 1) * 6 + v_col < ty.business_seats THEN 'business' END;
    ELSIF v_row <= v_first_r + v_biz_r + v_econ_r THEN
        RETURN CASE WHEN (v_row - v_first_r - v_biz_r - 1) * 6 + v_col < ty.economy_seats THEN 'economy' END;
    END IF;
    RETURN NULL;
END $$;

-- A seat must exist on the flight's aircraft and be in the cabin of the ticket's fare class.
-- Checked only when the seat (or fare class) changes, so existing assignments are never re-judged.
CREATE OR REPLACE FUNCTION fn_ticket_seat_check() RETURNS trigger AS $$
DECLARE
    v_type  INT;
    v_cabin TEXT;
    v_fc    TEXT;
    v_want  TEXT;
BEGIN
    IF NEW.seat_number IS NULL OR NEW.ticket_status IN ('cancelled', 'refunded') THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE'
       AND NEW.seat_number IS NOT DISTINCT FROM OLD.seat_number
       AND NEW.fare_class_id = OLD.fare_class_id THEN
        RETURN NEW;
    END IF;

    SELECT a.type_id INTO v_type
      FROM flight f JOIN aircraft a ON a.aircraft_id = f.aircraft_id
     WHERE f.flight_id = NEW.flight_id;

    v_cabin := fn_seat_cabin(v_type, NEW.seat_number);
    IF v_cabin IS NULL THEN
        RAISE EXCEPTION 'Seat % does not exist on this aircraft', NEW.seat_number;
    END IF;

    SELECT name INTO v_fc FROM fare_class WHERE fare_class_id = NEW.fare_class_id;
    v_want := fn_fare_cabin(v_fc);
    IF v_cabin <> v_want THEN
        RAISE EXCEPTION 'Seat % is in the % cabin, but a % ticket must sit in the % cabin',
                        NEW.seat_number, v_cabin, v_fc, v_want;
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ticket_seat_check ON ticket;
CREATE TRIGGER trg_ticket_seat_check
    BEFORE INSERT OR UPDATE OF seat_number, fare_class_id ON ticket
    FOR EACH ROW EXECUTE FUNCTION fn_ticket_seat_check();
