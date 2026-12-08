import { useEffect, useState } from 'react';
import { Edit2, Plus, Trash2 } from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../components/ToastContext';

const EMPTY = { iataCode: '', icaoCode: '', name: '', city: '', country: '', timezone: 'Asia/Karachi', numberOfTerminals: 1 };

export default function AdminAirports() {
  const [airports, setAirports] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState(null);
  const toast = useToast();

  const load = () => {
    api.get('/admin/airports').then((d) => setAirports(d.airports || [])).catch((e) => toast.error(e.message));
  };

  useEffect(() => { load(); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (editingId) {
        await api.put(`/admin/airports/${editingId}`, form);
        toast.success('Airport updated');
      } else {
        await api.post('/admin/airports', form);
        toast.success('Airport created');
      }
      setForm(EMPTY);
      setEditingId(null);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleEdit = (a) => {
    setEditingId(a.airport_id);
    setForm({
      iataCode: a.iata_code,
      icaoCode: a.icao_code || '',
      name: a.name,
      city: a.city,
      country: a.country,
      timezone: a.timezone,
      numberOfTerminals: a.number_of_terminals,
    });
  };

  const handleDelete = async (id) => {
    try {
      await api.del(`/admin/airports/${id}`);
      toast.success('Airport deleted');
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Airports Management (Full CRUD)</h1>
        <p className="text-sm text-slate-500">Deleting an airport referenced by flights/staff shows FK protection (SQLSTATE 23503)</p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
        <div>
          <label className="block text-xs text-slate-500 mb-1">IATA (3 chars) *</label>
          <input required maxLength={3} value={form.iataCode} onChange={(e) => setForm({ ...form, iataCode: e.target.value.toUpperCase() })} placeholder="PEW" className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono uppercase" />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">ICAO (4 chars)</label>
          <input maxLength={4} value={form.icaoCode} onChange={(e) => setForm({ ...form, icaoCode: e.target.value.toUpperCase() })} placeholder="OPPS" className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono uppercase" />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs text-slate-500 mb-1">Airport Name *</label>
          <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Bacha Khan International Airport" className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">City *</label>
          <input required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="Peshawar" className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Country *</label>
          <input required value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} placeholder="Pakistan" className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">IANA Timezone *</label>
          <input required value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })} placeholder="Asia/Karachi" className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        </div>
        <div className="flex gap-2">
          <input type="number" min="1" required value={form.numberOfTerminals} onChange={(e) => setForm({ ...form, numberOfTerminals: e.target.value })} className="w-20 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" title="Terminals" />
          <button type="submit" className="flex-1 inline-flex items-center justify-center gap-1 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer">
            <Plus className="w-3.5 h-3.5" />
            {editingId ? 'Update' : 'Add Airport'}
          </button>
          {editingId && (
            <button type="button" onClick={() => { setEditingId(null); setForm(EMPTY); }} className="px-2 text-xs text-slate-500">Cancel</button>
          )}
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="text-left px-4 py-3">IATA / ICAO</th>
              <th className="text-left px-4 py-3">Name</th>
              <th className="text-left px-4 py-3">City / Country</th>
              <th className="text-left px-4 py-3">Timezone</th>
              <th className="text-center px-4 py-3">Terminals</th>
              <th className="text-right px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {airports.map((a) => (
              <tr key={a.airport_id}>
                <td className="px-4 py-3 font-mono font-bold">{a.iata_code} <span className="text-slate-400 font-normal">{a.icao_code}</span></td>
                <td className="px-4 py-3 font-medium">{a.name}</td>
                <td className="px-4 py-3 text-slate-600">{a.city}, {a.country}</td>
                <td className="px-4 py-3 text-xs font-mono text-slate-500">{a.timezone}</td>
                <td className="px-4 py-3 text-center">{a.number_of_terminals}</td>
                <td className="px-4 py-3 text-right space-x-1">
                  <button onClick={() => handleEdit(a)} className="p-1.5 text-slate-600 hover:text-sky-600 cursor-pointer"><Edit2 className="w-4 h-4" /></button>
                  <button onClick={() => handleDelete(a.airport_id)} className="p-1.5 text-slate-600 hover:text-rose-600 cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
