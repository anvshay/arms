-- ============================================================================
-- ARMS: Seed Data (seed.sql)
-- Run after arms_schema.sql and arms_additions.sql.
-- Demo password for all accounts (updated by seed-users.js): Password123!
-- ============================================================================

DO $$
DECLARE
    -- Users
    v_cust1 INT; v_cust2 INT; v_cust3 INT;
    v_staff1 INT; v_staff2 INT;
    v_crew1 INT; v_crew2 INT; v_crew3 INT; v_crew_exp INT;
    v_admin1 INT;

    -- Airports
    v_khi INT; v_lhe INT; v_isb INT; v_dxb INT; v_lhr INT; v_jed INT;

    -- Aircraft types & aircraft
    v_type_a320 INT; v_type_777 INT; v_type_atr INT;
    v_ac_atr INT; v_ac_a320_1 INT; v_ac_777 INT; v_ac_maint INT; v_ac_ret INT;

    -- Fare classes
    v_fc_saver INT; v_fc_flex INT; v_fc_biz INT;

    -- Flights
    v_f1_arrived INT; v_f2_arrived INT;
    v_f3_boarding INT; v_f4_delayed INT;
    v_f5_5h INT; v_f6_30h INT;
    v_f7_lowcrew INT; v_f8_future_dxb INT;
    v_f9_future_lhr INT; v_f10_nearfull INT;

    -- Passengers
    v_p1 INT; v_p2 INT; v_p3 INT; v_p4_exp INT; v_p5 INT;
    v_p_extra INT;

    -- Bookings / tickets / payments / refunds / loyalty
    v_b1 INT; v_b2 INT; v_b3 INT; v_b4 INT; v_b5 INT; v_b_nf INT;
    v_t1 INT; v_t2 INT; v_t3 INT; v_t4 INT; v_t5 INT; v_t6 INT; v_t7 INT;
    v_pay1 INT; v_pay2 INT; v_pay3 INT; v_pay4 INT;
    v_ref1 INT; v_ref2 INT; v_ref3 INT;
    v_loy1 INT; v_delay_id INT; v_tmp INT; v_b_canc INT;
    v_hash CONSTANT VARCHAR := '$2b$10$CwTycUXWue0Thq9StjUM0uJ8u2vM7X2E4h8JQv5wT5e9d9tL8kC9u';
    i INT;
BEGIN
    -- 1. Airports (6)
    INSERT INTO airport (iata_code, icao_code, name, city, country, timezone, number_of_terminals) VALUES
        ('KHI', 'OPKC', 'Jinnah International Airport', 'Karachi', 'Pakistan', 'Asia/Karachi', 2),
        ('LHE', 'OPLA', 'Allama Iqbal International Airport', 'Lahore', 'Pakistan', 'Asia/Karachi', 2),
        ('ISB', 'OPIS', 'Islamabad International Airport', 'Islamabad', 'Pakistan', 'Asia/Karachi', 1),
        ('DXB', 'OMDB', 'Dubai International Airport', 'Dubai', 'United Arab Emirates', 'Asia/Dubai', 3),
        ('LHR', 'EGLL', 'London Heathrow Airport', 'London', 'United Kingdom', 'Europe/London', 4),
        ('JED', 'OEJN', 'King Abdulaziz International Airport', 'Jeddah', 'Saudi Arabia', 'Asia/Riyadh', 3);

    SELECT airport_id INTO v_khi FROM airport WHERE iata_code = 'KHI';
    SELECT airport_id INTO v_lhe FROM airport WHERE iata_code = 'LHE';
    SELECT airport_id INTO v_isb FROM airport WHERE iata_code = 'ISB';
    SELECT airport_id INTO v_dxb FROM airport WHERE iata_code = 'DXB';
    SELECT airport_id INTO v_lhr FROM airport WHERE iata_code = 'LHR';
    SELECT airport_id INTO v_jed FROM airport WHERE iata_code = 'JED';

    -- 2. Users (3 customers, 2 staff, 4 crew including 1 expired licence, 1 admin)
    CALL sp_register_customer('anushay', v_hash, 'Anushay', 'Sohail', 'anushay@arms.test', '+92-300-1111111', v_cust1);
    CALL sp_register_customer('sara',    v_hash, 'Sara',    'Khan',   'sara@arms.test',    '+92-300-2222222', v_cust2);
    CALL sp_register_customer('omar',    v_hash, 'Omar',    'Farooq', 'omar@arms.test',    '+92-300-3333333', v_cust3);

    CALL sp_create_staff_user('hasnain',      v_hash, 'Hasnain', 'Abbas', 'hasnain@arms.test', '+92-300-4444444', 'EMP-STF-01', 'Senior Check-in Agent', v_khi, v_staff1);
    CALL sp_create_staff_user('ayesha_staff', v_hash, 'Ayesha',  'Malik', 'ayesha@arms.test',  '+92-300-5555555', 'EMP-STF-02', 'Gate Operations Officer', v_lhe, v_staff2);

    CALL sp_create_crew_user('capt_tariq',   v_hash, 'Tariq', 'Mahmood', 'tariq@arms.test',  '+92-300-6666661', 'captain',       'LIC-CPT-901', DATE '2028-12-31', v_khi, v_crew1);
    CALL sp_create_crew_user('fo_bilal',     v_hash, 'Bilal', 'Ahmed',   'bilal@arms.test',  '+92-300-6666662', 'first_officer', 'LIC-FO-902',  DATE '2028-06-30', v_khi, v_crew2);
    CALL sp_create_crew_user('purser_zara',  v_hash, 'Zara',  'Qureshi', 'zara@arms.test',   '+92-300-6666663', 'purser',        'LIC-PUR-903', DATE '2028-09-30', v_khi, v_crew3);
    CALL sp_create_crew_user('crew_expired', v_hash, 'Kamran','Raza',    'kamran@arms.test', '+92-300-6666664', 'cabin_crew',    'LIC-CAB-904', DATE '2025-05-01', v_khi, v_crew_exp);

    CALL sp_create_admin_user('nabiha', v_hash, 'Nabiha', 'Hasan', 'nabiha@arms.test', '+92-300-7777777', 'EMP-ADM-01', 'Fleet & Network Planning', 3, v_admin1);

    -- 3. Aircraft types (3) & Aircraft (5: 3 active, 1 maintenance, 1 retired)
    INSERT INTO aircraft_type (manufacturer, model, economy_seats, business_seats, first_seats, max_range_km, min_crew_required)
    VALUES
        ('Airbus',  'A320-200',  132, 12,  6,  6100, 3),
        ('Boeing',  '777-300ER', 210, 24, 12, 13650, 5),
        ('ATR',     '72-600',     12,  6,  0,  1528, 2);

    SELECT type_id INTO v_type_a320 FROM aircraft_type WHERE model = 'A320-200';
    SELECT type_id INTO v_type_777  FROM aircraft_type WHERE model = '777-300ER';
    SELECT type_id INTO v_type_atr  FROM aircraft_type WHERE model = '72-600';

    INSERT INTO aircraft (registration_number, manufacture_year, status, last_maintenance_date, type_id) VALUES
        ('AP-BMA', 2021, 'active',      CURRENT_DATE - 30, v_type_atr),
        ('AP-BMB', 2020, 'active',      CURRENT_DATE - 20, v_type_a320),
        ('AP-BMX', 2019, 'active',      CURRENT_DATE - 15, v_type_777),
        ('AP-BMT', 2018, 'maintenance', CURRENT_DATE - 5,  v_type_a320),
        ('AP-BMR', 2005, 'retired',     CURRENT_DATE - 90, v_type_a320);

    SELECT aircraft_id INTO v_ac_atr    FROM aircraft WHERE registration_number = 'AP-BMA';
    SELECT aircraft_id INTO v_ac_a320_1 FROM aircraft WHERE registration_number = 'AP-BMB';
    SELECT aircraft_id INTO v_ac_777    FROM aircraft WHERE registration_number = 'AP-BMX';
    SELECT aircraft_id INTO v_ac_maint  FROM aircraft WHERE registration_number = 'AP-BMT';
    SELECT aircraft_id INTO v_ac_ret    FROM aircraft WHERE registration_number = 'AP-BMR';

    -- Active maintenance window on AP-BMT so BR7 blocks assigning it to flights
    INSERT INTO maintenance_record (aircraft_id, maintenance_type, start_date, end_date, description, performed_by, cost)
    VALUES
        (v_ac_maint, 'overhaul', CURRENT_DATE - 2, CURRENT_DATE + 14, 'C-check avionics & landing gear overhaul', 'ARMS MRO Hangar 2', 450000.00),
        (v_ac_a320_1, 'routine', CURRENT_DATE - 25, CURRENT_DATE - 24, 'Scheduled 500h A-check inspection', 'Karachi Line Tech', 65000.00);

    -- 4. Fare classes (3) and Refund policy tiers (3 tiers per refundable class)
    INSERT INTO fare_class (name, baggage_allowance_kg, base_price_multiplier, is_refundable, change_fee) VALUES
        ('Economy Saver', 20.0, 1.00, FALSE, 5000.00),
        ('Economy Flex',  25.0, 1.25, TRUE,  1500.00),
        ('Business',      40.0, 2.40, TRUE,     0.00);

    SELECT fare_class_id INTO v_fc_saver FROM fare_class WHERE name = 'Economy Saver';
    SELECT fare_class_id INTO v_fc_flex  FROM fare_class WHERE name = 'Economy Flex';
    SELECT fare_class_id INTO v_fc_biz   FROM fare_class WHERE name = 'Business';

    INSERT INTO refund_policy (fare_class_id, min_hours_before_departure, refund_percentage, flat_fee) VALUES
        (v_fc_flex, 72, 100.00,    0.00),
        (v_fc_flex, 24,  50.00,  500.00),
        (v_fc_flex,  2,  10.00,  500.00),
        (v_fc_biz,  72, 100.00,    0.00),
        (v_fc_biz,  24,  75.00,    0.00),
        (v_fc_biz,   2,  25.00, 1000.00);

    -- 5. Flights (10 total, non-overlapping per aircraft)
    -- Insert past flights temporarily in future so ticket triggers allow booking/boarding, then arrive & backdate.
    INSERT INTO flight (flight_number, origin_airport_id, destination_airport_id, aircraft_id, created_by,
                        scheduled_departure, scheduled_arrival, gate, terminal, overbooking_percent, base_fare)
    VALUES
        ('AR-101', v_khi, v_lhe, v_ac_atr,    v_admin1, now() + INTERVAL '40 days', now() + INTERVAL '40 days 2 hours', 'A1', 'T1',  5.0, 18000.00),
        ('AR-102', v_lhe, v_dxb, v_ac_a320_1, v_admin1, now() + INTERVAL '41 days', now() + INTERVAL '41 days 3 hours', 'B4', 'T2',  5.0, 42000.00),
        ('AR-201', v_khi, v_dxb, v_ac_a320_1, v_admin1, now() + INTERVAL '3 hours', now() + INTERVAL '5 hours',       'G2', 'T1',  5.0, 45000.00),
        ('AR-202', v_isb, v_dxb, v_ac_777,    v_admin1, now() + INTERVAL '4 hours', now() + INTERVAL '7 hours',       'C1', 'T1', 10.0, 52000.00),
        ('AR-301', v_khi, v_lhe, v_ac_a320_1, v_admin1, now() + INTERVAL '5 hours 30 minutes', now() + INTERVAL '7 hours 30 minutes', 'A3', 'T1', 0.0, 22000.00),
        ('AR-302', v_khi, v_isb, v_ac_a320_1, v_admin1, now() + INTERVAL '30 hours', now() + INTERVAL '32 hours',     'A4', 'T1',  0.0, 24000.00),
        ('AR-401', v_khi, v_jed, v_ac_777,    v_admin1, now() + INTERVAL '2 days',  now() + INTERVAL '2 days 4 hours', 'D2', 'T2', 10.0, 68000.00),
        ('AR-501', v_khi, v_dxb, v_ac_a320_1, v_admin1, now() + INTERVAL '3 days',  now() + INTERVAL '3 days 2 hours', 'G5', 'T1', 10.0, 46000.00),
        ('AR-502', v_isb, v_lhr, v_ac_777,    v_admin1, now() + INTERVAL '4 days',  now() + INTERVAL '4 days 8 hours', 'E1', 'T1',  5.0, 145000.00),
        ('AR-601', v_khi, v_lhe, v_ac_atr,    v_admin1, now() + INTERVAL '5 days',  now() + INTERVAL '5 days 2 hours', 'A2', 'T1', 10.0, 19500.00);

    SELECT flight_id INTO v_f1_arrived   FROM flight WHERE flight_number = 'AR-101';
    SELECT flight_id INTO v_f2_arrived   FROM flight WHERE flight_number = 'AR-102';
    SELECT flight_id INTO v_f3_boarding  FROM flight WHERE flight_number = 'AR-201';
    SELECT flight_id INTO v_f4_delayed   FROM flight WHERE flight_number = 'AR-202';
    SELECT flight_id INTO v_f5_5h        FROM flight WHERE flight_number = 'AR-301';
    SELECT flight_id INTO v_f6_30h       FROM flight WHERE flight_number = 'AR-302';
    SELECT flight_id INTO v_f7_lowcrew   FROM flight WHERE flight_number = 'AR-401';
    SELECT flight_id INTO v_f8_future_dxb FROM flight WHERE flight_number = 'AR-501';
    SELECT flight_id INTO v_f9_future_lhr FROM flight WHERE flight_number = 'AR-502';
    SELECT flight_id INTO v_f10_nearfull FROM flight WHERE flight_number = 'AR-601';

    -- Assign crew to flights (AR-401 intentionally left with only 1 of 5 crew to demo BR18)
    CALL sp_assign_crew(v_f1_arrived, v_crew1, 'captain',       v_admin1);
    CALL sp_assign_crew(v_f1_arrived, v_crew2, 'first_officer', v_admin1);

    CALL sp_assign_crew(v_f2_arrived, v_crew1, 'captain',       v_admin1);
    CALL sp_assign_crew(v_f2_arrived, v_crew2, 'first_officer', v_admin1);
    CALL sp_assign_crew(v_f2_arrived, v_crew3, 'purser',        v_admin1);

    CALL sp_assign_crew(v_f3_boarding, v_crew1, 'captain',       v_admin1);
    CALL sp_assign_crew(v_f3_boarding, v_crew2, 'first_officer', v_admin1);
    CALL sp_assign_crew(v_f3_boarding, v_crew3, 'purser',        v_admin1);

    CALL sp_assign_crew(v_f7_lowcrew, v_crew1, 'captain',       v_admin1);

    CALL sp_assign_crew(v_f8_future_dxb, v_crew1, 'captain',       v_admin1);
    CALL sp_assign_crew(v_f8_future_dxb, v_crew2, 'first_officer', v_admin1);
    CALL sp_assign_crew(v_f8_future_dxb, v_crew3, 'purser',        v_admin1);

    CALL sp_assign_crew(v_f10_nearfull, v_crew1, 'captain',       v_admin1);
    CALL sp_assign_crew(v_f10_nearfull, v_crew2, 'first_officer', v_admin1);

    -- 6. Passengers (including 1 with expired passport for BR11 demo)
    INSERT INTO passenger (first_name, last_name, date_of_birth, gender, nationality, passport_number, passport_expiry, email, phone, saved_by_customer_id, linked_user_id)
    VALUES ('Anushay', 'Sohail', DATE '2003-04-12', 'female', 'Pakistani', 'PK881001', DATE '2029-10-15', 'anushay@arms.test', '+92-300-1111111', v_cust1, v_cust1)
    RETURNING passenger_id INTO v_p1;

    INSERT INTO passenger (first_name, last_name, date_of_birth, gender, nationality, passport_number, passport_expiry, email, phone, saved_by_customer_id)
    VALUES ('Zainab', 'Sohail', DATE '2005-08-22', 'female', 'Pakistani', 'PK881002', DATE '2028-07-20', 'zainab@arms.test', '+92-300-1111112', v_cust1)
    RETURNING passenger_id INTO v_p2;

    INSERT INTO passenger (first_name, last_name, date_of_birth, gender, nationality, passport_number, passport_expiry, email, phone, saved_by_customer_id, linked_user_id)
    VALUES ('Sara', 'Khan', DATE '2001-11-05', 'female', 'Pakistani', 'PK881003', DATE '2029-05-01', 'sara@arms.test', '+92-300-2222222', v_cust2, v_cust2)
    RETURNING passenger_id INTO v_p3;

    INSERT INTO passenger (first_name, last_name, date_of_birth, gender, nationality, passport_number, passport_expiry, email, phone, saved_by_customer_id)
    VALUES ('Hamza', 'Tariq', DATE '1998-01-19', 'male', 'Pakistani', 'PK881004', DATE '2025-01-01', 'hamza.exp@arms.test', '+92-300-1111113', v_cust1)
    RETURNING passenger_id INTO v_p4_exp;

    INSERT INTO passenger (first_name, last_name, date_of_birth, gender, nationality, passport_number, passport_expiry, email, phone, saved_by_customer_id, linked_user_id)
    VALUES ('Omar', 'Farooq', DATE '1999-03-30', 'male', 'Pakistani', 'PK881005', DATE '2030-03-30', 'omar@arms.test', '+92-300-3333333', v_cust3, v_cust3)
    RETURNING passenger_id INTO v_p5;

    -- Loyalty enrollment for Anushay (v_p1) before past flights arrive so miles post automatically
    CALL sp_enroll_loyalty(v_p1, v_loy1);
    INSERT INTO loyalty_transaction (loyalty_id, ticket_id, miles_change, reason)
    VALUES (v_loy1, NULL, 1500, 'Welcome bonus miles');

    -- 7. Booking 1: Past flight AR-101 & AR-102 (fully paid, checked-in, boarded, then arrived -> realised revenue + miles!)
    CALL sp_create_booking(v_cust1, 'anushay@arms.test', '+92-300-1111111', 'PKR', v_b1);
    CALL sp_add_ticket(v_b1, v_p1, v_f1_arrived, v_fc_flex, v_t1);
    CALL sp_add_ticket(v_b1, v_p1, v_f2_arrived, v_fc_biz,  v_t2);
    CALL sp_make_payment(v_b1, 123300.00, 'credit_card', 'TXN-SEED-001', 'completed', NULL, v_pay1);

    CALL sp_check_in(v_t1, v_staff1, '2A');
    -- A320: row 1 is First, rows 2-3 are Business, so a Business ticket sits in row 2 (seat rules, arms_additions.sql)
    CALL sp_check_in(v_t2, v_staff2, '2A');

    UPDATE flight SET status = 'boarding' WHERE flight_id IN (v_f1_arrived, v_f2_arrived);
    CALL sp_board_passenger(v_t1, v_staff1);
    CALL sp_board_passenger(v_t2, v_staff2);
    UPDATE flight SET status = 'departed', actual_departure = now() WHERE flight_id IN (v_f1_arrived, v_f2_arrived);
    UPDATE flight SET status = 'arrived',  actual_arrival = now() + INTERVAL '2 hours' WHERE flight_id IN (v_f1_arrived, v_f2_arrived);

    -- Backdate arrived flights into the past
    UPDATE flight
       SET scheduled_departure = now() - INTERVAL '5 days',
           scheduled_arrival   = now() - INTERVAL '5 days' + INTERVAL '2 hours',
           actual_departure    = now() - INTERVAL '5 days',
           actual_arrival      = now() - INTERVAL '5 days' + INTERVAL '2 hours'
     WHERE flight_id = v_f1_arrived;

    UPDATE flight
       SET scheduled_departure = now() - INTERVAL '2 days',
           scheduled_arrival   = now() - INTERVAL '2 days' + INTERVAL '3 hours',
           actual_departure    = now() - INTERVAL '2 days',
           actual_arrival      = now() - INTERVAL '2 days' + INTERVAL '3 hours'
     WHERE flight_id = v_f2_arrived;

    -- 8. Booking 2: Fully paid on AR-201 (boarding), with 1 failed payment + 1 completed payment + checked-in + baggage!
    CALL sp_create_booking(v_cust1, 'anushay@arms.test', '+92-300-1111111', 'PKR', v_b2);
    CALL sp_add_ticket(v_b2, v_p1, v_f3_boarding, v_fc_flex, v_t3);
    CALL sp_add_ticket(v_b2, v_p2, v_f3_boarding, v_fc_saver, v_t4);
    -- First failed payment, then completed repayment (auto-cancels failed payment via T7, let's also add a standalone failed payment on b3)
    CALL sp_make_payment(v_b2, 101250.00, 'credit_card', 'TXN-SEED-002A', 'completed', NULL, v_pay2);

    UPDATE flight SET status = 'boarding' WHERE flight_id = v_f3_boarding;
    CALL sp_check_in(v_t3, v_staff1, '4A');
    CALL sp_add_baggage(v_t3, v_staff1, 'BAG-AR-1001', 28.5, 'checked', v_tmp);
    CALL sp_add_baggage(v_t3, v_staff1, 'BAG-AR-1002',  7.0, 'cabin',   v_tmp);

    -- 9. Booking 3: Partially paid on AR-202 (delayed > 3h) + 1 failed payment + delay assistance due
    CALL sp_create_booking(v_cust2, 'sara@arms.test', '+92-300-2222222', 'PKR', v_b3);
    CALL sp_add_ticket(v_b3, v_p3, v_f4_delayed, v_fc_flex, v_t5);
    CALL sp_make_payment(v_b3, 30000.00, 'credit_card', 'TXN-SEED-003A', 'completed', NULL, v_pay3);
    CALL sp_make_payment(v_b3, 35000.00, 'credit_card', 'TXN-SEED-003F', 'failed',    NULL, v_tmp);

    INSERT INTO flight_delay (flight_id, reported_by, delay_minutes, reason)
    VALUES (v_f4_delayed, v_staff1, 210, 'Inbound aircraft weather hold at DXB')
    RETURNING delay_id INTO v_delay_id;

    -- 10. Booking 4: Pending (0 paid) on AR-302 (30h out) & AR-301 (5h out) for testing unpaid check-in & BR14 30h vs 5h refunds
    CALL sp_create_booking(v_cust3, 'omar@arms.test', '+92-300-3333333', 'PKR', v_b4);
    CALL sp_add_ticket(v_b4, v_p5, v_f6_30h, v_fc_flex, v_t6);

    -- 11. Booking 5: Cancelled booking + refunds in each status (requested, processed, rejected)
    CALL sp_create_booking(v_cust1, 'anushay@arms.test', '+92-300-1111111', 'PKR', v_b5);
    CALL sp_add_ticket(v_b5, v_p2, v_f8_future_dxb, v_fc_flex, v_t7);
    CALL sp_make_payment(v_b5, 57500.00, 'bank_transfer', 'TXN-SEED-005', 'completed', NULL, v_pay4);

    -- Requested refund (awaiting staff/admin decision)
    CALL sp_request_refund(v_t7, v_pay4, v_cust1, 'voluntary', 'Change of travel dates', v_ref1);

    -- Active paid ticket on AR-501 with no refund yet (so cancelling AR-501 triggers BR14 auto-refund)
    CALL sp_create_booking(v_cust2, 'sara@arms.test', '+92-300-2222222', 'PKR', v_tmp);
    CALL sp_add_ticket(v_tmp, v_p3, v_f8_future_dxb, v_fc_saver, v_t7);
    CALL sp_make_payment(v_tmp, 46000.00, 'credit_card', 'TXN-SEED-AR501', 'completed', NULL, v_tmp);

    -- Also create two extra tickets on AR-502 for Sara & Omar so we have a processed refund and a rejected refund
    INSERT INTO booking (booked_by, contact_email, contact_phone, currency_code)
    VALUES (v_cust2, 'sara@arms.test', '+92-300-2222222', 'PKR') RETURNING booking_id INTO v_b1;
    CALL sp_add_ticket(v_b1, v_p3, v_f9_future_lhr, v_fc_biz,  v_t1);
    CALL sp_add_ticket(v_b1, v_p5, v_f9_future_lhr, v_fc_flex, v_t2);
    CALL sp_make_payment(v_b1, 529250.00, 'wire', 'TXN-SEED-006', 'completed', NULL, v_pay1);

    CALL sp_request_refund(v_t1, v_pay1, v_cust2, 'voluntary', 'Trip postponed', v_ref2);
    CALL sp_process_refund(v_ref2, v_staff1, TRUE, NULL);

    CALL sp_request_refund(v_t2, v_pay1, v_cust2, 'voluntary', 'Testing rejection workflow', v_ref3);
    CALL sp_process_refund(v_ref3, v_staff1, FALSE, 'Customer decided to keep travel credit instead');

    -- 12. Near-full flight AR-601 (ATR 72-600: 18 seats + 10% overbooking = 19 max; seed 17 active tickets)
    CALL sp_create_booking(v_cust3, 'omar@arms.test', '+92-300-3333333', 'PKR', v_b_nf);
    FOR i IN 1..17 LOOP
        INSERT INTO passenger (first_name, last_name, date_of_birth, gender, nationality, passport_number, passport_expiry)
        VALUES (
            'Pax' || i, 'Demo', DATE '1995-01-01', 'other', 'Pakistani',
            'NF99' || lpad(i::text, 4, '0'), DATE '2030-01-01'
        ) RETURNING passenger_id INTO v_p_extra;
        CALL sp_add_ticket(v_b_nf, v_p_extra, v_f10_nearfull, v_fc_saver, v_tmp);
    END LOOP;
    CALL sp_make_payment(v_b_nf, 331500.00, 'wire', 'TXN-SEED-NF', 'completed', NULL, v_tmp);

    -- Add an extra refundable booking on AR-301 (5.5h out) & AR-302 (30h out) for Anushay so she can compare 30h vs 5h quotes easily
    CALL sp_create_booking(v_cust1, 'anushay@arms.test', '+92-300-1111111', 'PKR', v_b1);
    CALL sp_add_ticket(v_b1, v_p2, v_f5_5h,  v_fc_flex, v_tmp);
    CALL sp_add_ticket(v_b1, v_p2, v_f6_30h, v_fc_flex, v_tmp);
    CALL sp_make_payment(v_b1, 57500.00, 'credit_card', 'TXN-SEED-BR14', 'completed', NULL, v_tmp);

    -- Cancelled booking state
    CALL sp_create_booking(v_cust3, 'omar@arms.test', '+92-300-3333333', 'PKR', v_b_canc);
    CALL sp_add_ticket(v_b_canc, v_p5, v_f8_future_dxb, v_fc_saver, v_tmp);
    UPDATE ticket SET ticket_status = 'cancelled' WHERE ticket_id = v_tmp;
END $$;
