-- ============================================================================
-- ARMS: sample / test data
--
-- Run ONCE, immediately after arms_schema.sql, on an empty database:
--     psql -d arms -v ON_ERROR_STOP=1 -f arms_schema.sql
--     psql -d arms -v ON_ERROR_STOP=1 -f arms_seed.sql
--
-- All demo accounts use the password:  Password123
-- (stored as bcrypt hashes, so the app's bcrypt / bcryptjs compare works)
--
--   admin_ops, admin_fin                      admins
--   staff_khi, staff_lhe, staff_isb           airport staff
--   capt_imran ... cabin_waqar                crew
--   ayesha, omar, zainab, usman               customers
--
-- Dates are relative to "now", so flights are always in the near future.
-- The script runs in one transaction: if anything fails, nothing is loaded.
-- ============================================================================

BEGIN;
SET LOCAL timezone = 'Asia/Karachi';
CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM user_account) THEN
        RAISE EXCEPTION 'Seed data is already loaded. Re-run arms_schema.sql first to start from an empty database.';
    END IF;
END $$;

-- ---- lookup helpers (temporary, vanish at the end of the session) ----------
CREATE FUNCTION pg_temp.uid(p TEXT)  RETURNS INT LANGUAGE sql AS $$ SELECT user_id      FROM user_account WHERE username = p $$;
CREATE FUNCTION pg_temp.pid(p TEXT)  RETURNS INT LANGUAGE sql AS $$ SELECT passenger_id FROM passenger    WHERE passport_number = p $$;
CREATE FUNCTION pg_temp.fid(p TEXT)  RETURNS INT LANGUAGE sql AS $$ SELECT flight_id    FROM flight       WHERE flight_number = p $$;
CREATE FUNCTION pg_temp.fcid(p TEXT) RETURNS INT LANGUAGE sql AS $$ SELECT fare_class_id FROM fare_class WHERE name = p $$;
CREATE FUNCTION pg_temp.apt(p TEXT)  RETURNS INT LANGUAGE sql AS $$ SELECT airport_id   FROM airport      WHERE iata_code = p $$;
CREATE FUNCTION pg_temp.acid(p TEXT) RETURNS INT LANGUAGE sql AS $$ SELECT aircraft_id  FROM aircraft     WHERE registration_number = p $$;

-- ============================================================================
-- 1. Reference data
-- ============================================================================
INSERT INTO airport (iata_code, icao_code, name, city, country, timezone, number_of_terminals) VALUES
 ('KHI','OPKC','Jinnah International Airport',          'Karachi',   'Pakistan','Asia/Karachi', 2),
 ('LHE','OPLA','Allama Iqbal International Airport',    'Lahore',    'Pakistan','Asia/Karachi', 2),
 ('ISB','OPIS','Islamabad International Airport',       'Islamabad', 'Pakistan','Asia/Karachi', 1),
 ('DXB','OMDB','Dubai International Airport',           'Dubai',     'UAE',     'Asia/Dubai',   3),
 ('LHR','EGLL','London Heathrow Airport',               'London',    'United Kingdom','Europe/London', 4);

INSERT INTO aircraft_type (manufacturer, model, economy_seats, business_seats, first_seats, max_range_km, min_crew_required) VALUES
 ('Airbus', 'A320-200',     138, 12, 0, 6150, 4),
 ('Boeing', '777-300ER',    300, 42, 8, 11000, 6),
 ('ATR',    '72-600',        70,  0, 0, 1500, 3);

INSERT INTO aircraft (registration_number, manufacture_year, status, type_id) VALUES
 ('AP-BLA', 2015, 'active',      (SELECT type_id FROM aircraft_type WHERE model = 'A320-200')),
 ('AP-BLB', 2017, 'active',      (SELECT type_id FROM aircraft_type WHERE model = 'A320-200')),
 ('AP-BKD', 2012, 'maintenance', (SELECT type_id FROM aircraft_type WHERE model = 'A320-200')),
 ('AP-BMN', 2019, 'active',      (SELECT type_id FROM aircraft_type WHERE model = '777-300ER')),
 ('AP-BKC', 2016, 'active',      (SELECT type_id FROM aircraft_type WHERE model = '72-600'));

INSERT INTO fare_class (name, baggage_allowance_kg, base_price_multiplier, is_refundable, change_fee) VALUES
 ('Economy Saver', 20, 0.80, FALSE, 0),
 ('Economy Flex',  30, 1.00, TRUE,  3000),
 ('Business',      40, 2.50, TRUE,  0),
 ('First',         50, 4.00, TRUE,  0);

-- Refund tiers: the row with the largest min_hours_before_departure <= hours left is used.
-- Economy Saver is non-refundable, so it has no tiers.
INSERT INTO refund_policy (fare_class_id, min_hours_before_departure, refund_percentage, flat_fee) VALUES
 (pg_temp.fcid('Economy Flex'),  0,  50, 2000),
 (pg_temp.fcid('Economy Flex'), 24,  70, 1500),
 (pg_temp.fcid('Economy Flex'), 72,  90, 1000),
 (pg_temp.fcid('Business'),      0,  70, 2000),
 (pg_temp.fcid('Business'),     24,  85, 1000),
 (pg_temp.fcid('Business'),     72, 100,    0),
 (pg_temp.fcid('First'),         0,  80, 2000),
 (pg_temp.fcid('First'),        24,  90, 1000),
 (pg_temp.fcid('First'),        72, 100,    0);

-- ============================================================================
-- 2. Users and role subtypes
-- ============================================================================
INSERT INTO user_account (username, password_hash, first_name, last_name, email, phone, user_role)
SELECT v.username, crypt('Password123', gen_salt('bf', 8)), v.fn, v.ln, v.email, v.phone, v.role
FROM (VALUES
 ('admin_ops',    'Sara',    'Khan',     'sara.khan@arms-air.example',       '0301-1000001', 'admin'),
 ('admin_fin',    'Tariq',   'Mehmood',  'tariq.mehmood@arms-air.example',   '0301-1000002', 'admin'),
 ('staff_khi',    'Bilal',   'Ahmed',    'bilal.ahmed@arms-air.example',     '0302-2000001', 'staff'),
 ('staff_lhe',    'Hira',    'Malik',    'hira.malik@arms-air.example',      '0302-2000002', 'staff'),
 ('staff_isb',    'Kashif',  'Mehmood',  'kashif.mehmood@arms-air.example',  '0302-2000003', 'staff'),
 ('capt_imran',   'Imran',   'Qureshi',  'imran.qureshi@arms-air.example',   '0303-3000001', 'crew'),
 ('capt_farah',   'Farah',   'Siddiqui', 'farah.siddiqui@arms-air.example',  '0303-3000002', 'crew'),
 ('fo_danish',    'Danish',  'Rauf',     'danish.rauf@arms-air.example',     '0303-3000003', 'crew'),
 ('fo_mehwish',   'Mehwish', 'Anwar',    'mehwish.anwar@arms-air.example',   '0303-3000004', 'crew'),
 ('purser_rabia', 'Rabia',   'Hussain',  'rabia.hussain@arms-air.example',   '0303-3000005', 'crew'),
 ('cabin_sana',   'Sana',    'Javed',    'sana.javed@arms-air.example',      '0303-3000006', 'crew'),
 ('cabin_adeel',  'Adeel',   'Mirza',    'adeel.mirza@arms-air.example',     '0303-3000007', 'crew'),
 ('cabin_nida',   'Nida',    'Farooq',   'nida.farooq@arms-air.example',     '0303-3000008', 'crew'),
 ('cabin_waqar',  'Waqar',   'Zafar',    'waqar.zafar@arms-air.example',     '0303-3000009', 'crew'),
 ('ayesha',       'Ayesha',  'Khan',     'ayesha.khan@example.com',          '0300-1112233', 'customer'),
 ('omar',         'Omar',    'Farooq',   'omar.farooq@example.com',          '0300-2223344', 'customer'),
 ('zainab',       'Zainab',  'Rehman',   'zainab.rehman@example.com',        '0300-3334455', 'customer'),
 ('usman',        'Usman',   'Tariq',    'usman.tariq@example.com',          '0300-4445566', 'customer')
) AS v(username, fn, ln, email, phone, role);

INSERT INTO admin (user_id, employee_number, department, access_level, hire_date) VALUES
 (pg_temp.uid('admin_ops'), 'ADM-001', 'Flight Operations', 3, DATE '2019-03-01'),
 (pg_temp.uid('admin_fin'), 'ADM-002', 'Finance',           2, DATE '2020-07-15');

INSERT INTO staff (user_id, employee_number, position, hire_date, airport_id) VALUES
 (pg_temp.uid('staff_khi'), 'STF-101', 'Check-in Agent',               DATE '2021-02-01', pg_temp.apt('KHI')),
 (pg_temp.uid('staff_lhe'), 'STF-102', 'Customer Service Supervisor',  DATE '2020-09-10', pg_temp.apt('LHE')),
 (pg_temp.uid('staff_isb'), 'STF-103', 'Ground Staff',                 DATE '2022-05-20', pg_temp.apt('ISB'));

-- cabin_nida has an expired licence and cabin_waqar is suspended: both are rejected by the crew-assignment trigger
INSERT INTO crew (user_id, crew_role, license_number, license_expiry, hire_date, status, base_airport_id) VALUES
 (pg_temp.uid('capt_imran'),   'captain',       'PK-CPL-1001', CURRENT_DATE + 900, DATE '2014-06-01', 'active',    pg_temp.apt('KHI')),
 (pg_temp.uid('capt_farah'),   'captain',       'PK-CPL-1002', CURRENT_DATE + 700, DATE '2016-01-12', 'active',    pg_temp.apt('LHE')),
 (pg_temp.uid('fo_danish'),    'first_officer', 'PK-CPL-2001', CURRENT_DATE + 800, DATE '2018-04-03', 'active',    pg_temp.apt('KHI')),
 (pg_temp.uid('fo_mehwish'),   'first_officer', 'PK-CPL-2002', CURRENT_DATE + 600, DATE '2019-08-19', 'active',    pg_temp.apt('ISB')),
 (pg_temp.uid('purser_rabia'), 'purser',        'PK-CAB-3001', CURRENT_DATE + 500, DATE '2015-11-25', 'active',    pg_temp.apt('KHI')),
 (pg_temp.uid('cabin_sana'),   'cabin_crew',    'PK-CAB-4001', CURRENT_DATE + 450, DATE '2020-02-02', 'active',    pg_temp.apt('KHI')),
 (pg_temp.uid('cabin_adeel'),  'cabin_crew',    'PK-CAB-4002', CURRENT_DATE + 400, DATE '2021-09-09', 'active',    pg_temp.apt('LHE')),
 (pg_temp.uid('cabin_nida'),   'cabin_crew',    'PK-CAB-4003', CURRENT_DATE - 10,  DATE '2017-05-05', 'active',    pg_temp.apt('KHI')),
 (pg_temp.uid('cabin_waqar'),  'cabin_crew',    'PK-CAB-4004', CURRENT_DATE + 300, DATE '2022-03-14', 'suspended', pg_temp.apt('ISB'));

INSERT INTO customer (user_id, preferred_payment_method, registration_date) VALUES
 (pg_temp.uid('ayesha'), 'credit_card', CURRENT_DATE - 400),
 (pg_temp.uid('omar'),   'wire',        CURRENT_DATE - 300),
 (pg_temp.uid('zainab'), 'credit_card', CURRENT_DATE - 120),
 (pg_temp.uid('usman'),  'bank_transfer', CURRENT_DATE - 30);

-- ============================================================================
-- 3. Passengers and loyalty
-- ============================================================================
-- Usman's passport expires in 20 days: bookings on PK305 (+30 days) must be rejected (BR11).
INSERT INTO passenger (first_name, last_name, date_of_birth, gender, nationality, passport_number, passport_expiry,
                       email, phone, saved_by_customer_id, linked_user_id) VALUES
 ('Ayesha', 'Khan',    DATE '1990-04-12', 'female', 'Pakistani', 'AB1234567', CURRENT_DATE + 1460, 'ayesha.khan@example.com',  '0300-1112233', pg_temp.uid('ayesha'), pg_temp.uid('ayesha')),
 ('Imran',  'Khan',    DATE '1988-09-03', 'male',   'Pakistani', 'AB2345678', CURRENT_DATE + 1200, NULL, NULL,                  pg_temp.uid('ayesha'), NULL),
 ('Zara',   'Khan',    DATE '2018-01-20', 'female', 'Pakistani', 'AB3456789', CURRENT_DATE + 900,  NULL, NULL,                  pg_temp.uid('ayesha'), NULL),
 ('Omar',   'Farooq',  DATE '1985-11-30', 'male',   'Pakistani', 'CD1234567', CURRENT_DATE + 1700, 'omar.farooq@example.com',   '0300-2223344', pg_temp.uid('omar'),   pg_temp.uid('omar')),
 ('Sana',   'Farooq',  DATE '1987-06-18', 'female', 'Pakistani', 'CD2345678', CURRENT_DATE + 1300, NULL, NULL,                  pg_temp.uid('omar'),   NULL),
 ('Zainab', 'Rehman',  DATE '1995-02-08', 'female', 'Pakistani', 'EF1234567', CURRENT_DATE + 2000, 'zainab.rehman@example.com', '0300-3334455', pg_temp.uid('zainab'), pg_temp.uid('zainab')),
 ('Usman',  'Tariq',   DATE '1992-07-25', 'male',   'Pakistani', 'GH1234567', CURRENT_DATE + 20,   'usman.tariq@example.com',   '0300-4445566', pg_temp.uid('usman'),  pg_temp.uid('usman')),
 ('Kamran', 'Tariq',   DATE '1958-12-01', 'male',   'Pakistani', 'GH2345678', CURRENT_DATE + 1100, NULL, NULL,                  pg_temp.uid('usman'),  NULL);

INSERT INTO loyalty_account (passenger_id, join_date) VALUES
 (pg_temp.pid('AB1234567'), CURRENT_DATE - 400),
 (pg_temp.pid('CD1234567'), CURRENT_DATE - 300),
 (pg_temp.pid('EF1234567'), CURRENT_DATE - 120);

-- the trigger on the ledger keeps miles_balance and tier up to date
INSERT INTO loyalty_transaction (loyalty_id, miles_change, reason)
SELECT loyalty_id, 21000, 'Balance migrated from previous programme'
  FROM loyalty_account WHERE passenger_id = pg_temp.pid('AB1234567');
INSERT INTO loyalty_transaction (loyalty_id, miles_change, reason)
SELECT loyalty_id, 52000, 'Balance migrated from previous programme'
  FROM loyalty_account WHERE passenger_id = pg_temp.pid('CD1234567');
INSERT INTO loyalty_transaction (loyalty_id, miles_change, reason)
SELECT loyalty_id, 500, 'Welcome bonus'
  FROM loyalty_account WHERE passenger_id = pg_temp.pid('EF1234567');

-- ============================================================================
-- 4. Flights
--    PK201 / PK202 are created in the future (so tickets can be sold) and
--    moved into the past further down, to give completed-flight history.
-- ============================================================================
INSERT INTO flight (flight_number, origin_airport_id, destination_airport_id, aircraft_id, created_by,
                    scheduled_departure, scheduled_arrival, gate, terminal, overbooking_percent, base_fare)
SELECT v.fn, pg_temp.apt(v.o), pg_temp.apt(v.d), pg_temp.acid(v.ac), pg_temp.uid('admin_ops'),
       v.dep, v.arr, v.gate, v.term, v.ob, v.fare
FROM (VALUES
 ('PK301','KHI','LHE','AP-BLA', date_trunc('day', now()) + interval '2 days 08:00',  date_trunc('day', now()) + interval '2 days 10:00',  'A4','1', 0::numeric, 18000::numeric),
 ('PK302','LHE','KHI','AP-BLA', date_trunc('day', now()) + interval '2 days 12:00',  date_trunc('day', now()) + interval '2 days 14:00',  'B2','1', 0, 17000),
 ('PK303','KHI','ISB','AP-BLB', date_trunc('day', now()) + interval '3 days 09:30',  date_trunc('day', now()) + interval '3 days 11:45',  'A6','1', 0, 20000),
 ('PK310','KHI','DXB','AP-BMN', date_trunc('day', now()) + interval '5 days 02:30',  date_trunc('day', now()) + interval '5 days 04:15',  'C1','2', 0, 45000),
 ('PK785','ISB','LHR','AP-BMN', date_trunc('day', now()) + interval '7 days 14:00',  date_trunc('day', now()) + interval '7 days 21:30',  'D3','1', 0, 95000),
 ('PK401','LHE','ISB','AP-BKC', date_trunc('day', now()) + interval '4 days 07:00',  date_trunc('day', now()) + interval '4 days 08:00',  'B1','1', 0, 9000),
 ('PK305','KHI','LHE','AP-BLB', date_trunc('day', now()) + interval '30 days 08:00', date_trunc('day', now()) + interval '30 days 10:00', 'A4','1', 0, 19000),
 ('PK399','KHI','LHE','AP-BLB', date_trunc('day', now()) + interval '1 day 06:00',   date_trunc('day', now()) + interval '1 day 08:00',   'A2','1', 5, 15000),
 ('PK320','ISB','KHI','AP-BLA', date_trunc('day', now()) + interval '6 days 16:00',  date_trunc('day', now()) + interval '6 days 18:00',  'B3','1', 0, 16000),
 ('PK333','KHI','ISB','AP-BLB', now() + interval '4 hours',                          now() + interval '6 hours',                          'A3','1', 0, 12000),
 ('PK201','KHI','LHE','AP-BLA', date_trunc('day', now()) + interval '60 days 08:00', date_trunc('day', now()) + interval '60 days 10:00', 'A4','1', 0, 16000),
 ('PK202','LHE','KHI','AP-BLA', date_trunc('day', now()) + interval '60 days 12:00', date_trunc('day', now()) + interval '60 days 14:00', 'B2','1', 0, 15500)
) AS v(fn, o, d, ac, dep, arr, gate, term, ob, fare);

-- ============================================================================
-- 5. Maintenance (AP-BKD is in the hangar, so no flights are assigned to it)
-- ============================================================================
INSERT INTO maintenance_record (aircraft_id, maintenance_type, start_date, end_date, description, performed_by, cost) VALUES
 (pg_temp.acid('AP-BLA'), 'routine',    CURRENT_DATE - 60, CURRENT_DATE - 55, 'A-check',                                   'Karachi Base Maintenance', 450000),
 (pg_temp.acid('AP-BMN'), 'inspection', CURRENT_DATE - 30, CURRENT_DATE - 29, 'Annual safety inspection',                  'Karachi Base Maintenance', 200000),
 (pg_temp.acid('AP-BKD'), 'overhaul',   CURRENT_DATE - 3,  CURRENT_DATE + 10, 'Cabin refurbishment and engine inspection', 'Karachi Base Maintenance', 1200000);

-- ============================================================================
-- 6. Crew rosters, bookings, payments, check-ins, refunds (via stored procedures)
-- ============================================================================
DO $seed$
DECLARE
    a1 INT := pg_temp.uid('admin_ops');
    s_khi INT := pg_temp.uid('staff_khi');
    s_lhe INT := pg_temp.uid('staff_lhe');
    s_isb INT := pg_temp.uid('staff_isb');
    c_ayesha INT := pg_temp.uid('ayesha');
    c_omar   INT := pg_temp.uid('omar');
    c_zainab INT := pg_temp.uid('zainab');
    c_usman  INT := pg_temp.uid('usman');
    cp1 INT := pg_temp.uid('capt_imran');   cp2 INT := pg_temp.uid('capt_farah');
    fo1 INT := pg_temp.uid('fo_danish');    fo2 INT := pg_temp.uid('fo_mehwish');
    pu1 INT := pg_temp.uid('purser_rabia');
    cc1 INT := pg_temp.uid('cabin_sana');   cc2 INT := pg_temp.uid('cabin_adeel');
    fc_saver INT := pg_temp.fcid('Economy Saver');
    fc_flex  INT := pg_temp.fcid('Economy Flex');
    fc_bus   INT := pg_temp.fcid('Business');
    p_ayesha INT := pg_temp.pid('AB1234567');
    p_imran  INT := pg_temp.pid('AB2345678');
    p_zara   INT := pg_temp.pid('AB3456789');
    p_omar   INT := pg_temp.pid('CD1234567');
    p_sana   INT := pg_temp.pid('CD2345678');
    p_zainab INT := pg_temp.pid('EF1234567');
    p_usman  INT := pg_temp.pid('GH1234567');
    p_kamran INT := pg_temp.pid('GH2345678');
    b INT; t1 INT; t2 INT; t3 INT; t4 INT; pay INT; rf INT; d INT; bg INT;
BEGIN
    -- ---------------- crew rosters (A320 needs 4, ATR 3, 777 6) ---------------
    CALL sp_assign_crew(pg_temp.fid('PK301'), cp1,'captain',a1);       CALL sp_assign_crew(pg_temp.fid('PK301'), fo1,'first_officer',a1);
    CALL sp_assign_crew(pg_temp.fid('PK301'), pu1,'purser',a1);        CALL sp_assign_crew(pg_temp.fid('PK301'), cc1,'cabin_crew',a1);
    CALL sp_assign_crew(pg_temp.fid('PK302'), cp1,'captain',a1);       CALL sp_assign_crew(pg_temp.fid('PK302'), fo1,'first_officer',a1);
    CALL sp_assign_crew(pg_temp.fid('PK302'), pu1,'purser',a1);        CALL sp_assign_crew(pg_temp.fid('PK302'), cc1,'cabin_crew',a1);
    CALL sp_assign_crew(pg_temp.fid('PK303'), cp2,'captain',a1);       CALL sp_assign_crew(pg_temp.fid('PK303'), fo2,'first_officer',a1);
    CALL sp_assign_crew(pg_temp.fid('PK303'), pu1,'purser',a1);        CALL sp_assign_crew(pg_temp.fid('PK303'), cc2,'cabin_crew',a1);
    CALL sp_assign_crew(pg_temp.fid('PK310'), cp1,'captain',a1);       CALL sp_assign_crew(pg_temp.fid('PK310'), fo1,'first_officer',a1);
    CALL sp_assign_crew(pg_temp.fid('PK310'), fo2,'first_officer',a1); CALL sp_assign_crew(pg_temp.fid('PK310'), pu1,'purser',a1);
    CALL sp_assign_crew(pg_temp.fid('PK310'), cc1,'cabin_crew',a1);    CALL sp_assign_crew(pg_temp.fid('PK310'), cc2,'cabin_crew',a1);
    CALL sp_assign_crew(pg_temp.fid('PK785'), cp1,'captain',a1);       CALL sp_assign_crew(pg_temp.fid('PK785'), fo1,'first_officer',a1);
    CALL sp_assign_crew(pg_temp.fid('PK785'), fo2,'first_officer',a1); CALL sp_assign_crew(pg_temp.fid('PK785'), pu1,'purser',a1);
    CALL sp_assign_crew(pg_temp.fid('PK785'), cc1,'cabin_crew',a1);    CALL sp_assign_crew(pg_temp.fid('PK785'), cc2,'cabin_crew',a1);
    CALL sp_assign_crew(pg_temp.fid('PK401'), cp2,'captain',a1);       CALL sp_assign_crew(pg_temp.fid('PK401'), fo2,'first_officer',a1);
    CALL sp_assign_crew(pg_temp.fid('PK401'), cc2,'cabin_crew',a1);
    CALL sp_assign_crew(pg_temp.fid('PK399'), cp2,'captain',a1);       CALL sp_assign_crew(pg_temp.fid('PK399'), fo2,'first_officer',a1);
    CALL sp_assign_crew(pg_temp.fid('PK399'), pu1,'purser',a1);        CALL sp_assign_crew(pg_temp.fid('PK399'), cc2,'cabin_crew',a1);
    CALL sp_assign_crew(pg_temp.fid('PK320'), cp1,'captain',a1);       CALL sp_assign_crew(pg_temp.fid('PK320'), fo1,'first_officer',a1);
    CALL sp_assign_crew(pg_temp.fid('PK320'), pu1,'purser',a1);        CALL sp_assign_crew(pg_temp.fid('PK320'), cc1,'cabin_crew',a1);
    CALL sp_assign_crew(pg_temp.fid('PK333'), cp2,'captain',a1);       CALL sp_assign_crew(pg_temp.fid('PK333'), fo2,'first_officer',a1);
    CALL sp_assign_crew(pg_temp.fid('PK333'), pu1,'purser',a1);        CALL sp_assign_crew(pg_temp.fid('PK333'), cc2,'cabin_crew',a1);
    CALL sp_assign_crew(pg_temp.fid('PK201'), cp1,'captain',a1);       CALL sp_assign_crew(pg_temp.fid('PK201'), fo1,'first_officer',a1);
    CALL sp_assign_crew(pg_temp.fid('PK201'), pu1,'purser',a1);        CALL sp_assign_crew(pg_temp.fid('PK201'), cc1,'cabin_crew',a1);
    CALL sp_assign_crew(pg_temp.fid('PK202'), cp1,'captain',a1);       CALL sp_assign_crew(pg_temp.fid('PK202'), fo1,'first_officer',a1);
    CALL sp_assign_crew(pg_temp.fid('PK202'), pu1,'purser',a1);        CALL sp_assign_crew(pg_temp.fid('PK202'), cc1,'cabin_crew',a1);
    -- PK305 (+30 days) is deliberately under-staffed: it shows up in v_crew_staffing with a shortfall
    CALL sp_assign_crew(pg_temp.fid('PK305'), cp1,'captain',a1);       CALL sp_assign_crew(pg_temp.fid('PK305'), fo1,'first_officer',a1);

    -- ---------------- B1: Ayesha + husband on PK301, failed card attempt then two instalments
    CALL sp_create_booking(c_ayesha, 'ayesha.khan@example.com', '0300-1112233', 'PKR', b);
    CALL sp_add_ticket(b, p_ayesha, pg_temp.fid('PK301'), fc_flex, t1);
    CALL sp_add_ticket(b, p_imran,  pg_temp.fid('PK301'), fc_flex, t2);
    CALL sp_make_payment(b, 16000, 'credit_card', 'TXN-1001-F', 'failed',    NULL, pay);
    CALL sp_make_payment(b, 20000, 'wire',        'TXN-1001-A', 'completed', NULL, pay);
    CALL sp_make_payment(b, 16000, 'credit_card', 'TXN-1001-B', 'completed', NULL, pay);   -- cancels the failed attempt
    INSERT INTO special_request (ticket_id, request_type, notes) VALUES (t2, 'special_meal', 'Vegetarian meal');

    -- ---------------- B2: Ayesha return flight PK302, paid, refund request waiting for staff
    CALL sp_create_booking(c_ayesha, 'ayesha.khan@example.com', '0300-1112233', 'PKR', b);
    CALL sp_add_ticket(b, p_ayesha, pg_temp.fid('PK302'), fc_flex, t1);
    CALL sp_make_payment(b, 17000, 'credit_card', 'TXN-1002', 'completed', NULL, pay);
    CALL sp_request_refund(t1, pay, c_ayesha, 'voluntary', 'Meeting rescheduled', rf);

    -- ---------------- B3: Omar (Business) + wife on Dubai flight PK310, already checked in
    CALL sp_create_booking(c_omar, 'omar.farooq@example.com', '0300-2223344', 'PKR', b);
    CALL sp_add_ticket(b, p_omar, pg_temp.fid('PK310'), fc_bus,  t1);
    CALL sp_add_ticket(b, p_sana, pg_temp.fid('PK310'), fc_flex, t2);
    CALL sp_make_payment(b, 157500, 'wire', 'TXN-1003', 'completed', s_khi, pay);
    CALL sp_check_in(t1, s_khi, '2A');
    CALL sp_add_baggage(t1, s_khi, 'KHI000101', 28, 'checked', bg);

    -- ---------------- B4: Zainab, non-refundable Saver fare on PK303
    CALL sp_create_booking(c_zainab, 'zainab.rehman@example.com', '0300-3334455', 'PKR', b);
    CALL sp_add_ticket(b, p_zainab, pg_temp.fid('PK303'), fc_saver, t1);
    CALL sp_make_payment(b, 16000, 'credit_card', 'TXN-1004', 'completed', NULL, pay);

    -- ---------------- B5: Usman + father on PK401, only partly paid (check-in is blocked until paid)
    CALL sp_create_booking(c_usman, 'usman.tariq@example.com', '0300-4445566', 'PKR', b);
    CALL sp_add_ticket(b, p_usman,  pg_temp.fid('PK401'), fc_flex, t1);
    CALL sp_add_ticket(b, p_kamran, pg_temp.fid('PK401'), fc_flex, t2);
    CALL sp_make_payment(b, 9000, 'credit_card', 'TXN-1005', 'completed', NULL, pay);
    INSERT INTO special_request (ticket_id, request_type, notes) VALUES (t2, 'wheelchair', 'Assistance from kerb to gate');

    -- ---------------- B6: three paid bookings on PK320 (cancel this flight to watch automatic refunds)
    CALL sp_create_booking(c_usman, 'usman.tariq@example.com', '0300-4445566', 'PKR', b);
    CALL sp_add_ticket(b, p_usman, pg_temp.fid('PK320'), fc_flex, t1);
    CALL sp_make_payment(b, 16000, 'bank_transfer', 'TXN-1006A', 'completed', NULL, pay);
    CALL sp_create_booking(c_omar, 'omar.farooq@example.com', '0300-2223344', 'PKR', b);
    CALL sp_add_ticket(b, p_omar, pg_temp.fid('PK320'), fc_bus, t1);
    CALL sp_make_payment(b, 40000, 'wire', 'TXN-1006B', 'completed', NULL, pay);
    CALL sp_create_booking(c_zainab, 'zainab.rehman@example.com', '0300-3334455', 'PKR', b);
    CALL sp_add_ticket(b, p_zainab, pg_temp.fid('PK320'), fc_saver, t1);
    CALL sp_make_payment(b, 12800, 'credit_card', 'TXN-1006C', 'completed', NULL, pay);

    -- ---------------- B7: delayed flight PK333 (delay >= 3h, so assistance is due)
    CALL sp_create_booking(c_omar, 'omar.farooq@example.com', '0300-2223344', 'PKR', b);
    CALL sp_add_ticket(b, p_omar, pg_temp.fid('PK333'), fc_flex, t1);
    CALL sp_add_ticket(b, p_sana, pg_temp.fid('PK333'), fc_flex, t2);
    CALL sp_make_payment(b, 24000, 'wire', 'TXN-1007A', 'completed', NULL, pay);
    CALL sp_create_booking(c_zainab, 'zainab.rehman@example.com', '0300-3334455', 'PKR', b);
    CALL sp_add_ticket(b, p_zainab, pg_temp.fid('PK333'), fc_flex, t3);
    CALL sp_make_payment(b, 12000, 'credit_card', 'TXN-1007B', 'completed', NULL, pay);
    INSERT INTO flight_delay (flight_id, reported_by, delay_minutes, reason)
    VALUES (pg_temp.fid('PK333'), s_khi, 200, 'Late arrival of the inbound aircraft')
    RETURNING delay_id INTO d;
    INSERT INTO passenger_assistance (ticket_id, delay_id, issued_by, assistance_type, cost)
    VALUES (t1, d, s_khi, 'meal', 1500);          -- only one ticket served so far; the rest still show in v_delay_assistance_due

    -- ---------------- B8: Zainab on tomorrow's flight PK399 (inside 24h: lowest refund tier)
    CALL sp_create_booking(c_zainab, 'zainab.rehman@example.com', '0300-3334455', 'PKR', b);
    CALL sp_add_ticket(b, p_zainab, pg_temp.fid('PK399'), fc_flex, t1);
    CALL sp_make_payment(b, 15000, 'credit_card', 'TXN-1008', 'completed', NULL, pay);

    -- ---------------- B9: Omar's wife on London PK785, refunded (processed by staff)
    CALL sp_create_booking(c_omar, 'omar.farooq@example.com', '0300-2223344', 'PKR', b);
    CALL sp_add_ticket(b, p_sana, pg_temp.fid('PK785'), fc_flex, t1);
    CALL sp_make_payment(b, 95000, 'wire', 'TXN-1009', 'completed', NULL, pay);
    CALL sp_request_refund(t1, pay, c_omar, 'voluntary', 'Visa application refused', rf);
    CALL sp_process_refund(rf, s_isb, TRUE);

    -- ---------------- History: PK201 (KHI-LHE) and PK202 (LHE-KHI) already flown
    CALL sp_create_booking(c_omar, 'omar.farooq@example.com', '0300-2223344', 'PKR', b);
    CALL sp_add_ticket(b, p_omar, pg_temp.fid('PK201'), fc_bus, t1);
    CALL sp_make_payment(b, 40000, 'wire', 'TXN-1010', 'completed', NULL, pay);
    CALL sp_check_in(t1, s_khi, '1A');
    UPDATE ticket SET boarding_status = 'boarded' WHERE ticket_id = t1;

    CALL sp_create_booking(c_ayesha, 'ayesha.khan@example.com', '0300-1112233', 'PKR', b);
    CALL sp_add_ticket(b, p_ayesha, pg_temp.fid('PK201'), fc_flex, t1);
    CALL sp_add_ticket(b, p_imran,  pg_temp.fid('PK201'), fc_flex, t2);
    CALL sp_add_ticket(b, p_ayesha, pg_temp.fid('PK202'), fc_flex, t3);
    CALL sp_add_ticket(b, p_imran,  pg_temp.fid('PK202'), fc_flex, t4);
    CALL sp_make_payment(b, 30000, 'wire',        'TXN-1011A', 'completed', NULL, pay);
    CALL sp_make_payment(b, 33000, 'credit_card', 'TXN-1011B', 'completed', NULL, pay);
    CALL sp_check_in(t1, s_khi, '12A');
    CALL sp_check_in(t2, s_khi, '12B');
    CALL sp_check_in(t3, s_lhe, '9C');            -- Imran never checks in for the return flight (no-show)
    CALL sp_add_baggage(t1, s_khi, 'KHI000201', 18, 'checked', bg);
    CALL sp_add_baggage(t2, s_khi, 'KHI000202', 36, 'checked', bg);   -- 6 kg over the 30 kg allowance -> excess fee
    UPDATE ticket SET boarding_status = 'boarded' WHERE ticket_id IN (t1, t2, t3);

    -- move the two flights into the past and run them through their lifecycle
    UPDATE flight
       SET scheduled_departure = date_trunc('day', now()) - interval '5 days' + interval '08:00',
           scheduled_arrival   = date_trunc('day', now()) - interval '5 days' + interval '10:00'
     WHERE flight_number = 'PK201';
    UPDATE flight
       SET scheduled_departure = date_trunc('day', now()) - interval '5 days' + interval '12:00',
           scheduled_arrival   = date_trunc('day', now()) - interval '5 days' + interval '14:00'
     WHERE flight_number = 'PK202';

    UPDATE flight SET status = 'boarding' WHERE flight_number IN ('PK201','PK202');
    UPDATE flight SET status = 'departed', actual_departure = scheduled_departure + interval '12 minutes'
     WHERE flight_number IN ('PK201','PK202');
    -- arrival realises revenue and credits loyalty miles to boarded passengers
    UPDATE flight SET status = 'arrived', actual_arrival = scheduled_arrival + interval '10 minutes'
     WHERE flight_number IN ('PK201','PK202');
END
$seed$;

COMMIT;

-- quick sanity summary
SELECT 'users' AS what, COUNT(*) FROM user_account
UNION ALL SELECT 'flights',  COUNT(*) FROM flight
UNION ALL SELECT 'bookings', COUNT(*) FROM booking
UNION ALL SELECT 'tickets',  COUNT(*) FROM ticket
UNION ALL SELECT 'payments', COUNT(*) FROM payment
UNION ALL SELECT 'refunds',  COUNT(*) FROM refund;
