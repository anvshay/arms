// Seat map convention (see utils/seatLayout.js): rows numbered from 1, 6 seats per row (A-C | aisle | D-F),
// First rows first, then Business, then Economy. When `allowedCabin` is given, seats in other cabins
// are disabled, matching the rule enforced by trigger trg_ticket_seat_check.
import { LETTERS, buildCabins, lettersInRow } from '../utils/seatLayout';

const CABIN_STYLE = {
  first: 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900',
  business: 'border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-900',
  economy: 'border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-900',
};

export default function SeatMap({ aircraft, takenSeats = [], selectedSeat, onSelect, allowedCabin = null }) {
  if (!aircraft) return null;

  const cabins = buildCabins(aircraft);
  const takenSet = new Set(takenSeats);

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-100">
        <div>
          <h3 className="font-semibold text-slate-900">
            Seat Map — {aircraft.manufacturer} {aircraft.model} ({aircraft.total_seats} seats)
          </h3>
          <p className="text-xs text-slate-500">
            {cabins.map((c) => `${c.label}: rows ${c.startRow}–${c.endRow}`).join(' · ')}
          </p>
          {allowedCabin && (
            <p className="text-xs text-indigo-700 font-medium mt-1">
              This ticket can only be seated in the {allowedCabin} cabin; other cabins are disabled.
            </p>
          )}
        </div>
        <div className="flex items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-100 border border-amber-300" /> First</span>
          <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-indigo-100 border border-indigo-300" /> Business</span>
          <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-sky-100 border border-sky-300" /> Economy</span>
          <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-slate-200 border border-slate-300" /> Taken / not allowed</span>
          <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-emerald-600" /> Selected</span>
        </div>
      </div>

      <div className="max-h-96 overflow-y-auto pr-2 space-y-1.5">
        {cabins.map((cabin) =>
          Array.from({ length: cabin.endRow - cabin.startRow + 1 }, (_, idx) => {
            const rowNum = cabin.startRow + idx;
            const present = new Set(lettersInRow(cabin, rowNum));
            const wrongCabin = allowedCabin !== null && allowedCabin !== cabin.key;
            return (
              <div key={rowNum} className="flex items-center justify-center gap-1.5">
                <span className="w-7 text-right text-xs font-mono text-slate-400 mr-1">{rowNum}</span>
                {LETTERS.map((letter, colIdx) => {
                  const seat = `${rowNum}${letter}`;
                  const exists = present.has(letter);
                  const isTaken = takenSet.has(seat);
                  const disabled = !exists || isTaken || wrongCabin;
                  const isSelected = selectedSeat === seat;
                  return (
                    <div key={seat} className="flex items-center">
                      {colIdx === 3 && <div className="w-5" />}
                      {exists ? (
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => onSelect(seat)}
                          title={
                            isTaken
                              ? `${seat} (Taken)`
                              : wrongCabin
                                ? `${seat} (${cabin.label} — not allowed for this ticket)`
                                : `${seat} (${cabin.label})`
                          }
                          className={`w-9 h-8 rounded text-xs font-semibold border transition ${
                            disabled
                              ? 'bg-slate-200 border-slate-300 text-slate-400 cursor-not-allowed'
                              : isSelected
                                ? 'bg-emerald-600 border-emerald-700 text-white shadow-sm'
                                : CABIN_STYLE[cabin.key]
                          }`}
                        >
                          {seat}
                        </button>
                      ) : (
                        <div className="w-9 h-8" aria-hidden="true" />
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
