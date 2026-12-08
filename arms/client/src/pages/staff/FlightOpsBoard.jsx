import { useEffect, useState } from 'react';
import { AlertTriangle, Clock, Gift, Radio } from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../components/ToastContext';
import { StatusBadge } from '../../components/Layout';
import { formatFlightTime, formatMoney } from '../../utils/format';

export default function FlightOpsBoard() {
  const [flights, setFlights] = useState([]);
  const [assistance, setAssistance] = useState({ due: [], issued: [] });
  const [delayForm, setDelayForm] = useState({ flightId: '', delayMinutes: 180, reason: '' });
  const [assistForm, setAssistForm] = useState({ ticketId: '', delayId: '', assistanceType: 'meal', cost: 2500 });
  const toast = useToast();

  const loadAll = async () => {
    try {
      const [fRes, aRes] = await Promise.all([api.get('/staff/flights'), api.get('/staff/assistance/due')]);
      setFlights(fRes.flights || []);
      setAssistance(aRes);
    } catch (err) {
      toast.error(err.message);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const changeStatus = async (flightId, status) => {
    try {
      await api.put(`/staff/flights/${flightId}/status`, { status });
      toast.success(
        status === 'arrived'
          ? 'Flight marked arrived (T3: revenue realised & loyalty miles posted)'
          : status === 'cancelled'
            ? 'Flight cancelled (BR14: automatic refunds created)'
            : `Flight status updated to ${status}`
      );
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const reportDelay = async (e) => {
    e.preventDefault();
    try {
      await api.post('/staff/delays', delayForm);
      toast.success('Delay reported (T13: flight marked delayed)');
      setDelayForm({ flightId: '', delayMinutes: 180, reason: '' });
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const issueAssistance = async (row) => {
    try {
      await api.post('/staff/assistance', {
        ticketId: row.ticket_id,
        delayId: row.delay_id,
        assistanceType: assistForm.assistanceType,
        cost: Number(assistForm.cost),
      });
      toast.success(`Issued ${assistForm.assistanceType} assistance for ${row.passenger_name}`);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <Radio className="w-6 h-6 text-sky-600" />
          Flight Operations Board
        </h1>
        <p className="text-sm text-slate-500">
          Transition status (enforces BR18 min crew on boarding/departed, T3 revenue+miles on arrived, BR14 auto-refund on cancel)
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="text-left px-4 py-3">Flight</th>
              <th className="text-left px-4 py-3">Route & Time</th>
              <th className="text-center px-4 py-3">Crew</th>
              <th className="text-center px-4 py-3">Sold / CI</th>
              <th className="text-left px-4 py-3">Status</th>
              <th className="text-right px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {flights.map((f) => {
              const crewLow = f.crew_assigned < f.min_crew_required;
              const isFinal = f.status === 'arrived' || f.status === 'cancelled';
              return (
                <tr key={f.flight_id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="font-mono font-bold text-slate-900">{f.flight_number}</div>
                    <div className="text-xs text-slate-500">{f.registration_number}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{f.origin_code} → {f.dest_code}</div>
                    <div className="text-xs text-slate-500">{formatFlightTime(f.scheduled_departure, f.origin_timezone)}</div>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded ${crewLow ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'}`}>
                      {f.crew_assigned} / {f.min_crew_required}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center text-xs font-medium">
                    {f.tickets_sold} / {f.checked_in_count}
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={f.status} /></td>
                  <td className="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                    {!isFinal && (
                      <>
                        <button onClick={() => changeStatus(f.flight_id, 'boarding')} className="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer">Boarding</button>
                        <button onClick={() => changeStatus(f.flight_id, 'departed')} className="px-2.5 py-1 rounded bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold cursor-pointer">Departed</button>
                        <button onClick={() => changeStatus(f.flight_id, 'arrived')} className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer">Arrived</button>
                        <button onClick={() => changeStatus(f.flight_id, 'cancelled')} className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer">Cancel</button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={reportDelay} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h2 className="font-semibold text-slate-900 flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-600" />
            Report Flight Delay
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <select
              required
              value={delayForm.flightId}
              onChange={(e) => setDelayForm({ ...delayForm, flightId: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Select flight...</option>
              {flights.filter((f) => !['arrived', 'cancelled'].includes(f.status)).map((f) => (
                <option key={f.flight_id} value={f.flight_id}>
                  {f.flight_number} ({f.origin_code}→{f.dest_code})
                </option>
              ))}
            </select>
            <input
              type="number"
              min="1"
              required
              value={delayForm.delayMinutes}
              onChange={(e) => setDelayForm({ ...delayForm, delayMinutes: e.target.value })}
              placeholder="Delay minutes"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <input
            required
            value={delayForm.reason}
            onChange={(e) => setDelayForm({ ...delayForm, reason: e.target.value })}
            placeholder="Reason (e.g. Air traffic control hold)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button type="submit" className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer">
            Log Delay
          </button>
        </form>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              Delay Assistance Due (3h+ delays)
            </h2>
            <div className="flex items-center gap-2 text-xs">
              <select
                value={assistForm.assistanceType}
                onChange={(e) => setAssistForm({ ...assistForm, assistanceType: e.target.value })}
                className="rounded border border-slate-300 px-2 py-1"
              >
                <option value="meal">Meal</option>
                <option value="hotel">Hotel</option>
                <option value="transport">Transport</option>
                <option value="voucher">Voucher</option>
              </select>
              <input
                type="number"
                min="0"
                value={assistForm.cost}
                onChange={(e) => setAssistForm({ ...assistForm, cost: e.target.value })}
                className="w-20 rounded border border-slate-300 px-2 py-1"
              />
            </div>
          </div>

          {assistance.due.length === 0 ? (
            <p className="text-xs text-slate-500">All affected passengers have received assistance.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-sm">
              {assistance.due.map((row) => (
                <div key={`${row.delay_id}-${row.ticket_id}`} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium text-slate-900">{row.passenger_name} (Ticket #{row.ticket_id})</div>
                    <div className="text-xs text-slate-500">{row.flight_number} · Delayed {row.delay_minutes} min</div>
                  </div>
                  <button
                    onClick={() => issueAssistance(row)}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Gift className="w-3.5 h-3.5" />
                    Issue
                  </button>
                </div>
              ))}
            </div>
          )}

          {assistance.issued.length > 0 && (
            <div className="pt-3 border-t border-slate-100">
              <div className="text-xs font-semibold text-slate-500 mb-1">Recently Issued</div>
              {assistance.issued.slice(0, 4).map((it) => (
                <div key={it.assistance_id} className="text-xs text-slate-600 flex justify-between py-0.5">
                  <span>{it.passenger_name} ({it.flight_number}) — {it.assistance_type}</span>
                  <span className="font-mono">{formatMoney(it.cost)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
