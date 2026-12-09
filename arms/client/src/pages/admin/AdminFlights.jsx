import { useEffect, useState } from 'react';
import { Ban, Pencil, Plus, X } from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../components/ToastContext';
import { StatusBadge } from '../../components/Layout';
import { formatFlightTime, formatMoney } from '../../utils/format';

// ISO timestamp -> value for <input type="datetime-local"> in the browser's time zone
function toLocalInput(iso) {
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function AdminFlights() {
  const [editingId, setEditingId] = useState(null);
  const [flights, setFlights] = useState([]);
  const [airports, setAirports] = useState([]);
  const [aircraft, setAircraft] = useState([]);
  const [form, setForm] = useState({
    flightNumber: '',
    originAirportId: '',
    destinationAirportId: '',
    aircraftId: '',
    scheduledDeparture: '',
    scheduledArrival: '',
    gate: 'A1',
    terminal: 'T1',
    overbookingPercent: 5,
    baseFare: 35000,
  });
  const toast = useToast();

  const load = async () => {
    try {
      const [fRes, apRes, acRes] = await Promise.all([
        api.get('/admin/flights'),
        api.get('/admin/airports'),
        api.get('/admin/aircraft'),
      ]);
      setFlights(fRes.flights || []);
      setAirports(apRes.airports || []);
      setAircraft(acRes.aircraft || []);
      if (apRes.airports?.length >= 2 && !form.originAirportId) {
        setForm((p) => ({
          ...p,
          originAirportId: String(apRes.airports[0].airport_id),
          destinationAirportId: String(apRes.airports[1].airport_id),
        }));
      }
      if (acRes.aircraft?.length > 0 && !form.aircraftId) {
        setForm((p) => ({ ...p, aircraftId: String(acRes.aircraft[0].aircraft_id) }));
      }
    } catch (err) {
      toast.error(err.message);
    }
  };

  useEffect(() => { load(); }, []);

  const handleSchedule = async (e) => {
    e.preventDefault();
    const payload = {
      ...form,
      scheduledDeparture: new Date(form.scheduledDeparture).toISOString(),
      scheduledArrival: new Date(form.scheduledArrival).toISOString(),
    };
    try {
      if (editingId) {
        await api.put(`/admin/flights/${editingId}`, payload);
        toast.success(`Flight ${form.flightNumber} updated`);
        setEditingId(null);
      } else {
        await api.post('/admin/flights', payload);
        toast.success(`Flight ${form.flightNumber} scheduled`);
      }
      setForm((p) => ({ ...p, flightNumber: '' }));
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const startEdit = (f) => {
    setEditingId(f.flight_id);
    setForm({
      flightNumber: f.flight_number,
      originAirportId: String(f.origin_airport_id),
      destinationAirportId: String(f.destination_airport_id),
      aircraftId: String(f.aircraft_id),
      scheduledDeparture: toLocalInput(f.scheduled_departure),
      scheduledArrival: toLocalInput(f.scheduled_arrival),
      gate: f.gate || '',
      terminal: f.terminal || '',
      overbookingPercent: Number(f.overbooking_percent),
      baseFare: Number(f.base_fare),
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setForm((p) => ({ ...p, flightNumber: '', scheduledDeparture: '', scheduledArrival: '' }));
  };

  const handleCancel = async (flight) => {
    try {
      await api.post(`/admin/flights/${flight.flight_id}/cancel`, {});
      toast.success(`Flight ${flight.flight_number} cancelled (BR14 auto-refunds created)`);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Flight Scheduling (BR4 & BR7)</h1>
        <p className="text-sm text-slate-500">
          PostgreSQL rejects same origin/destination (BR4), overlapping aircraft (<code className="text-xs bg-slate-200 px-1 rounded">23P01</code>), retired aircraft, and maintenance clashes (BR7)
        </p>
      </div>

      <form onSubmit={handleSchedule} className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
        {editingId && (
          <div className="sm:col-span-4 flex items-center justify-between rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-900">
            <span>
              Editing flight <strong>{form.flightNumber}</strong>. Only scheduled or delayed flights can be edited; once tickets are sold the route and aircraft are locked.
            </span>
            <button type="button" onClick={cancelEdit} className="inline-flex items-center gap-1 text-xs font-semibold cursor-pointer">
              <X className="w-3.5 h-3.5" /> Cancel edit
            </button>
          </div>
        )}
        <div>
          <label className="block text-xs text-slate-500 mb-1">Flight Number *</label>
          <input required placeholder="AR-701" value={form.flightNumber} onChange={(e) => setForm({ ...form, flightNumber: e.target.value.toUpperCase() })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono uppercase" />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Origin *</label>
          <select required value={form.originAirportId} onChange={(e) => setForm({ ...form, originAirportId: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
            {airports.map((a) => <option key={a.airport_id} value={a.airport_id}>{a.iata_code} ({a.city})</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Destination *</label>
          <select required value={form.destinationAirportId} onChange={(e) => setForm({ ...form, destinationAirportId: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
            {airports.map((a) => <option key={a.airport_id} value={a.airport_id}>{a.iata_code} ({a.city})</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Aircraft *</label>
          <select required value={form.aircraftId} onChange={(e) => setForm({ ...form, aircraftId: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
            {aircraft.map((a) => (
              <option key={a.aircraft_id} value={a.aircraft_id}>
                {a.registration_number} ({a.model}) [{a.status}]
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Scheduled Departure *</label>
          <input type="datetime-local" required value={form.scheduledDeparture} onChange={(e) => setForm({ ...form, scheduledDeparture: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Scheduled Arrival *</label>
          <input type="datetime-local" required value={form.scheduledArrival} onChange={(e) => setForm({ ...form, scheduledArrival: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-xs text-slate-500 mb-1">Base Fare</label>
            <input type="number" min="0" required value={form.baseFare} onChange={(e) => setForm({ ...form, baseFare: e.target.value })} className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Overbook %</label>
            <input type="number" min="0" max="20" step="0.5" required value={form.overbookingPercent} onChange={(e) => setForm({ ...form, overbookingPercent: e.target.value })} className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" />
          </div>
        </div>
        <button type="submit" className="inline-flex items-center justify-center gap-1.5 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold px-4 py-2 rounded-lg cursor-pointer">
          {editingId ? <Pencil className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {editingId ? 'Save Changes' : 'Schedule Flight'}
        </button>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="text-left px-4 py-3">Flight</th>
              <th className="text-left px-4 py-3">Route</th>
              <th className="text-left px-4 py-3">Aircraft</th>
              <th className="text-left px-4 py-3">Departure</th>
              <th className="text-right px-4 py-3">Base Fare</th>
              <th className="text-center px-4 py-3">Crew</th>
              <th className="text-left px-4 py-3">Status</th>
              <th className="text-right px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {flights.map((f) => (
              <tr key={f.flight_id}>
                <td className="px-4 py-3 font-mono font-bold">{f.flight_number}</td>
                <td className="px-4 py-3 font-medium">{f.origin_code} → {f.dest_code}</td>
                <td className="px-4 py-3 text-xs">{f.registration_number} ({f.aircraft_model})</td>
                <td className="px-4 py-3 text-xs text-slate-600">{formatFlightTime(f.scheduled_departure, f.origin_timezone)}</td>
                <td className="px-4 py-3 text-right font-mono text-xs">{formatMoney(f.base_fare)}</td>
                <td className="px-4 py-3 text-center text-xs">
                  <span className={f.shortfall > 0 ? 'text-rose-700 font-bold' : 'text-emerald-700 font-semibold'}>
                    {f.crew_assigned}/{f.min_crew_required}
                  </span>
                </td>
                <td className="px-4 py-3"><StatusBadge status={f.status} /></td>
                <td className="px-4 py-3 text-right space-x-2">
                  {['scheduled', 'delayed'].includes(f.status) && (
                    <button
                      onClick={() => startEdit(f)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" /> Edit
                    </button>
                  )}
                  {!['departed', 'arrived', 'cancelled'].includes(f.status) && (
                    <button
                      onClick={() => handleCancel(f)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      <Ban className="w-3 h-3" /> Cancel
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
