// Section 5 Seat Map Convention:
// Rows numbered from 1; first first_seats/6 rows are First Class,
// next business_seats/6 rows are Business, remainder are Economy;
// 6 seats per row (A-C | aisle | D-F).

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export default function SeatMap({ aircraft, takenSeats = [], selectedSeat, onSelect }) {
  if (!aircraft) return null;

  const firstRows = Math.floor((aircraft.first_seats || 0) / 6);
  const bizRows = Math.floor((aircraft.business_seats || 0) / 6);
  const econRows = Math.floor((aircraft.economy_seats || 0) / 6);
  const totalRows = firstRows + bizRows + econRows;
  const takenSet = new Set(takenSeats);

  const getCabin = (rowNum) => {
    if (rowNum <= firstRows) return { label: 'First Class', color: 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900' };
    if (rowNum <= firstRows + bizRows) return { label: 'Business', color: 'border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-900' };
    return { label: 'Economy', color: 'border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-900' };
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-100">
        <div>
          <h3 className="font-semibold text-slate-900">
            Seat Map — {aircraft.manufacturer} {aircraft.model} ({aircraft.total_seats} seats)
          </h3>
          <p className="text-xs text-slate-500">
            First: rows 1–{firstRows || 0} · Business: rows {firstRows + 1}–{firstRows + bizRows} · Economy: rows {firstRows + bizRows + 1}–{totalRows}
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-100 border border-amber-300" /> First</span>
          <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-indigo-100 border border-indigo-300" /> Business</span>
          <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-sky-100 border border-sky-300" /> Economy</span>
          <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-slate-200 border border-slate-300" /> Taken</span>
          <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-emerald-600" /> Selected</span>
        </div>
      </div>

      <div className="max-h-96 overflow-y-auto pr-2 space-y-1.5">
        {Array.from({ length: totalRows }, (_, idx) => {
          const rowNum = idx + 1;
          const cabin = getCabin(rowNum);
          return (
            <div key={rowNum} className="flex items-center justify-center gap-1.5">
              <span className="w-7 text-right text-xs font-mono text-slate-400 mr-1">{rowNum}</span>
              {LETTERS.map((letter, colIdx) => {
                const seat = `${rowNum}${letter}`;
                const isTaken = takenSet.has(seat);
                const isSelected = selectedSeat === seat;
                return (
                  <div key={seat} className="flex items-center">
                    {colIdx === 3 && <div className="w-5" />}
                    <button
                      type="button"
                      disabled={isTaken}
                      onClick={() => onSelect(seat)}
                      title={isTaken ? `${seat} (Taken)` : `${seat} (${cabin.label})`}
                      className={`w-9 h-8 rounded text-xs font-semibold border transition ${
                        isTaken
                          ? 'bg-slate-200 border-slate-300 text-slate-400 cursor-not-allowed'
                          : isSelected
                            ? 'bg-emerald-600 border-emerald-700 text-white shadow-sm'
                            : cabin.color
                      }`}
                    >
                      {seat}
                    </button>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
