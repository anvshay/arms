import { useEffect, useState } from 'react';
import { Edit2, Plus, Trash2, Users } from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../components/ToastContext';
import { formatDateOnly } from '../../utils/format';

const EMPTY_FORM = {
  firstName: '',
  lastName: '',
  dateOfBirth: '',
  gender: 'male',
  nationality: 'Pakistani',
  passportNumber: '',
  passportExpiry: '',
  email: '',
  phone: '',
};

export default function SavedPassengers() {
  const [passengers, setPassengers] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const toast = useToast();

  const load = () => {
    api.get('/passengers')
      .then((d) => setPassengers(d.passengers || []))
      .catch((e) => toast.error(e.message));
  };

  useEffect(() => {
    load();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (editingId) {
        await api.put(`/passengers/${editingId}`, form);
        toast.success('Passenger updated');
      } else {
        await api.post('/passengers', form);
        toast.success('Passenger saved');
      }
      setForm(EMPTY_FORM);
      setEditingId(null);
      setShowForm(false);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleEdit = (p) => {
    setForm({
      firstName: p.first_name,
      lastName: p.last_name,
      dateOfBirth: formatDateOnly(p.date_of_birth),
      gender: p.gender || 'other',
      nationality: p.nationality,
      passportNumber: p.passport_number,
      passportExpiry: formatDateOnly(p.passport_expiry),
      email: p.email || '',
      phone: p.phone || '',
    });
    setEditingId(p.passenger_id);
    setShowForm(true);
  };

  const handleRemove = async (id) => {
    try {
      await api.del(`/passengers/${id}`);
      toast.success('Passenger unlinked from your saved list');
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Saved Passengers</h1>
          <p className="text-sm text-slate-500">Manage traveller profiles for faster booking</p>
        </div>
        <button
          onClick={() => {
            setEditingId(null);
            setForm(EMPTY_FORM);
            setShowForm((v) => !v);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Passenger
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="font-semibold text-slate-900">{editingId ? 'Edit Passenger' : 'New Passenger'}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">First Name *</label>
              <input required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Last Name *</label>
              <input required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Gender</label>
              <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Date of Birth *</label>
              <input type="date" required value={form.dateOfBirth} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Nationality *</label>
              <input required value={form.nationality} onChange={(e) => setForm({ ...form, nationality: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Passport Number *</label>
              <input required value={form.passportNumber} onChange={(e) => setForm({ ...form, passportNumber: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Passport Expiry *</label>
              <input type="date" required value={form.passportExpiry} onChange={(e) => setForm({ ...form, passportExpiry: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Email</label>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Phone</label>
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-xs text-slate-600 cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer">
              {editingId ? 'Save Changes' : 'Create Passenger'}
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="text-left px-4 py-3">Passenger</th>
              <th className="text-left px-4 py-3">Passport</th>
              <th className="text-left px-4 py-3">Expiry</th>
              <th className="text-left px-4 py-3">Loyalty</th>
              <th className="text-right px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {passengers.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  <Users className="w-5 h-5 mx-auto mb-1 text-slate-400" />
                  No saved passengers yet.
                </td>
              </tr>
            ) : (
              passengers.map((p) => {
                const isExpired = new Date(p.passport_expiry) < new Date();
                return (
                  <tr key={p.passenger_id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{p.first_name} {p.last_name}</div>
                      <div className="text-xs text-slate-500">{p.nationality} · DOB {formatDateOnly(p.date_of_birth)}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">{p.passport_number}</td>
                    <td className="px-4 py-3">
                      <span className={`text-xs font-medium ${isExpired ? 'text-rose-700 bg-rose-50 px-2 py-0.5 rounded' : 'text-slate-700'}`}>
                        {formatDateOnly(p.passport_expiry)} {isExpired && '(Expired)'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {p.loyalty_id ? (
                        <span className="capitalize bg-amber-100 text-amber-900 px-2 py-0.5 rounded font-semibold">
                          {p.tier} ({p.miles_balance} mi)
                        </span>
                      ) : (
                        <span className="text-slate-400">Not enrolled</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right space-x-1">
                      <button onClick={() => handleEdit(p)} className="p-1.5 text-slate-600 hover:text-sky-600 cursor-pointer" title="Edit">
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button onClick={() => handleRemove(p.passenger_id)} className="p-1.5 text-slate-600 hover:text-rose-600 cursor-pointer" title="Remove">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
