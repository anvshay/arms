// Seat layout convention (mirrors fn_seat_cabin in db/arms_additions.sql):
// 6 seats per row (A-C | aisle | D-F). First rows come first, then Business, then Economy.
// Each cabin gets ceil(seats / 6) rows; the last row of a cabin only has the seats that are left,
// so aircraft whose seat counts are not multiples of 6 lose no seats and show no phantom seats.
// Pure functions, no React: also imported by server/test-fixes.js to check they agree with the database.

export const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
const PER_ROW = LETTERS.length;

const CABIN_DEFS = [
  { key: 'first', label: 'First Class', field: 'first_seats' },
  { key: 'business', label: 'Business', field: 'business_seats' },
  { key: 'economy', label: 'Economy', field: 'economy_seats' },
];

// Cabins that exist on the aircraft, with their row range: [{ key, label, seats, startRow, endRow }]
export function buildCabins(aircraft) {
  const cabins = [];
  let nextRow = 1;
  for (const def of CABIN_DEFS) {
    const seats = Number(aircraft?.[def.field]) || 0;
    if (seats <= 0) continue;
    const rows = Math.ceil(seats / PER_ROW);
    cabins.push({ key: def.key, label: def.label, seats, startRow: nextRow, endRow: nextRow + rows - 1 });
    nextRow += rows;
  }
  return cabins;
}

// Letters that exist in a row of a cabin (the last row of a cabin may be partial).
export function lettersInRow(cabin, rowNum) {
  if (rowNum === cabin.endRow) {
    const remainder = cabin.seats % PER_ROW;
    if (remainder !== 0) return LETTERS.slice(0, remainder);
  }
  return LETTERS;
}

// Cabin key of a seat like "12A", or null when the seat does not exist on this aircraft.
export function seatCabin(cabins, seat) {
  const m = /^([0-9]{1,2})([A-F])$/.exec(seat || '');
  if (!m) return null;
  const row = Number(m[1]);
  const cabin = cabins.find((c) => row >= c.startRow && row <= c.endRow);
  if (!cabin) return null;
  return lettersInRow(cabin, row).includes(m[2]) ? cabin.key : null;
}
