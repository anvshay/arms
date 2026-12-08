import { useEffect, useState } from 'react';
import { Plus, Wrench } from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../components/ToastContext';
import { formatDateOnly, formatMoney } from '../../utils/format';

export default function AdminMaintenance() {
  const [records, setRecords] = useState([]);
  const [aircraft, setAircraft] = useState([]);
  const [form, setForm] = useState({
    aircraftId: '',
    maintenanceType: 'routine',
    startDate: '',
    endDate: '',
    description: '',
    performedBy: '',
    cost: 0,
  });
  const toast = useToast();

  const load = async () => {
    try {
      const [mRes, aRes] = await Promise.all([api.get('/admin/maintenance'), api.get('/admin/aircraft')]);
      setRecords(mRes.records || []);
      setAircraft(aRes.aircraft || []);
      if (aRes.aircraft?.length > 0 && !form.aircraftId) {
        setForm((p) => ({ ...p, aircraftId: String(aRes.aircraft[0].aircraft_id) }));
      }
    } catch (err) {
      toast.error(err.message);
    }
  };

  useEffect(() => { load(); }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post('/admin/maintenance', form);
      toast.success('Maintenance record logged');
      setForm((p) => ({ ...p, description: '', performedBy: '', cost: 0 }));
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Maintenance Log (BR7)</h1>
        <p className="text-sm text-slate-500">
          Logging maintenance overlapping scheduled/delayed/boarding flights is blocked by trigger T12
        </p>
      </div>

      <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
        <div>
          <label className="block text-xs text-slate-500 mb-1">Aircraft *</label>
          <select required value={form.aircraftId} onChange={(e) => setForm({ ...form, aircraftId: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
            {aircraft.map((a) => (
              <option key={a.aircraft_id} value={a.aircraft_id}>{a.registration_number} ({a.model})</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Type *</label>
          <select value={form.maintenanceType} onChange={(e) => setForm({ ...form, maintenanceType: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
            <option value="routine">Routine</option>
            <option value="inspection">Inspection</option>
            <option value="repair">Repair</option>
            <option value="overhaul">Overhaul</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Start Date *</label>
          <input type="date" required value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">End Date</label>
          <input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Performed By</label>
          <input value={form.performedBy} onChange={(e) => setForm({ ...form, performedBy: e.target.value })} placeholder="ARMS MRO Hangar" className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Cost (PKR)</label>
          <input type="number" min="0" step="0.01" value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Description</label>
          <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Work summary" className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        </div>
        <button type="submit" className="inline-flex items-center justify-center gap-1.5 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold py-2 px-4 rounded-lg cursor-pointer">
          <Plus className="w-4 h-4" /> Log Work
        </button>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="text-left px-4 py-3">Aircraft</th>
              <th className="text-left px-4 py-3">Type</th>
              <th className="text-left px-4 py-3">Window</th>
              <th className="text-left px-4 py-3">Performed By</th>
              <th className="text-left px-4 py-3">Description</th>
              <th className="text-right px-4 py-3">Cost</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {records.map((r) => (
              <tr key={r.maintenance_id}>
                <td className="px-4 py-3 font-mono font-bold">{r.registration_number} <span className="font-sans font-normal text-xs text-slate-500">({r.aircraft_model})</span></td>
                <td className="px-4 py-3 capitalize"><span className="inline-flex items-center gap-1"><Wrench className="w-3.5 h-3.5 text-slate-400" />{r.maintenance_type}</span></td>
                <td className="px-4 py-3 text-xs">{formatDateOnly(r.start_date)} → {r.end_date ? formatDateOnly(r.end_date) : 'Ongoing'}</td>
                <td className="px-4 py-3 text-xs">{r.performed_by || '—'}</td>
                <td className="px-4 py-3 text-xs text-slate-600">{r.description || '—'}</td>
                <td className="px-4 py-3 text-right font-mono font-semibold">{formatMoney(r.cost)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
