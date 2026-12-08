const UNIQUE_CONSTRAINT_MAP = {
  user_account_username_key: 'This username is already taken',
  user_account_email_key: 'An account with this email is already registered',
  passenger_passport_number_key: 'A passenger with this passport number already exists',
  passenger_linked_user_id_key: 'This customer already has a linked passenger record',
  uq_ticket_seat: 'This seat is already taken on this flight',
  uq_ticket_passenger_flight: 'This passenger already holds an active ticket on this flight',
  baggage_tag_number_key: 'This baggage tag number is already in use',
  uq_flight_number_departure: 'A flight with this number and departure time already exists',
  airport_iata_code_key: 'An airport with this IATA code already exists',
  airport_icao_code_key: 'An airport with this ICAO code already exists',
  aircraft_type_manufacturer_model_key: 'This aircraft manufacturer and model already exists',
  aircraft_registration_number_key: 'An aircraft with this registration number already exists',
  fare_class_name_key: 'A fare class with this name already exists',
  refund_policy_fare_class_id_min_hours_before_departure_key:
    'A refund policy tier for these hours already exists for this fare class',
  flight_crew_pkey: 'This crew member is already assigned to this flight',
  uq_refund_one_per_ticket: 'A refund request already exists for this ticket',
  loyalty_account_passenger_id_key: 'This passenger is already enrolled in the loyalty programme',
  staff_employee_number_key: 'This employee number is already in use',
  admin_employee_number_key: 'This employee number is already in use',
  crew_license_number_key: 'This crew licence number is already in use',
  payment_transaction_reference_key: 'This transaction reference already exists',
};

const CHECK_CONSTRAINT_MAP = {
  ck_user_email: 'Please enter a valid email address',
  ck_flight_airports: 'Origin and destination airports must be different',
  ck_flight_times: 'Scheduled arrival must be after scheduled departure',
  ck_flight_actuals: 'Actual arrival must be after actual departure',
  ck_seat_format: 'Seat number must be 1–2 digits followed by A–F (e.g. 12A)',
  ck_checkin_staff: 'Only airport staff can check passengers in',
  ck_refund_one_processor: 'A refund can only have one processor',
  ck_refund_amount: 'Refund amount cannot exceed original amount',
  ck_refund_rejection: 'A rejection reason is required when rejecting a refund',
  ck_maint_dates: 'Maintenance end date cannot be earlier than start date',
  baggage_weight_kg_check: 'Baggage weight must be greater than 0 kg and at most 60 kg',
  flight_overbooking_percent_check: 'Overbooking percentage must be between 0 and 20',
  payment_amount_check: 'Payment amount must be greater than 0',
  passenger_date_of_birth_check: 'Date of birth must be on or after 1900-01-01',
  flight_delay_delay_minutes_check: 'Delay duration must be greater than 0 minutes',
  airport_number_of_terminals_check: 'Number of terminals must be greater than 0',
};

export function pgErrorToMessage(err) {
  if (!err) return { status: 500, message: 'Unexpected server error' };

  switch (err.code) {
    case 'P0001':
      return { status: 400, message: err.message };

    case '23505':
      return {
        status: 409,
        message: UNIQUE_CONSTRAINT_MAP[err.constraint] || 'A record with this unique value already exists',
      };

    case '23P01':
      return {
        status: 409,
        message: 'This aircraft already has an overlapping flight',
      };

    case '23514':
      return {
        status: 400,
        message: CHECK_CONSTRAINT_MAP[err.constraint] || `Invalid value (${err.constraint || 'check constraint'})`,
      };

    case '23503':
      if (err.detail && err.detail.includes('is still referenced')) {
        return { status: 409, message: 'This record is in use and cannot be deleted' };
      }
      return { status: 400, message: 'Referenced record was not found' };

    case '23502':
      return {
        status: 400,
        message: `Missing required field${err.column ? `: ${err.column}` : ''}`,
      };

    case '22P02':
      return { status: 400, message: 'Invalid input syntax or format' };

    default:
      return { status: 500, message: err.message || 'Database operation failed' };
  }
}

export function handleRouteError(res, err) {
  if (err && err.httpStatus) {
    return res.status(err.httpStatus).json({ error: err.message });
  }
  const { status, message } = pgErrorToMessage(err);
  if (status >= 500) {
    console.error('[ARMS DB/Server Error]', err);
  }
  return res.status(status).json({ error: message });
}
