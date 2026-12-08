import { useEffect, useState } from 'react';
import { Award, Save, Sparkles } from 'lucide-react';
import { api } from '../../api';
import { useAuth } from '../../AuthContext';
import { useToast } from '../../components/ToastContext';
import { formatDateOnly } from '../../utils/format';

export default function ProfileLoyalty() {
  const { user, refreshUser } = useAuth();
  const toast = useToast();

  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    preferredPaymentMethod: 'credit_card',
  });
  const [passengers, setPassengers] = useState([]);
  const [loyalty, setLoyalty] = useState({ accounts: [], transactions: [] });
  const [enrollPaxId, setEnrollPaxId] = useState('');

  const loadAll = async () => {
    try {
      const [loyRes, paxRes] = await Promise.all([api.get('/loyalty'), api.get('/passengers')]);
      setLoyalty(loyRes);
      setPassengers(paxRes.passengers || []);
      if (paxRes.passengers?.length > 0 && !enrollPaxId) {
        setEnrollPaxId(String(paxRes.passengers[0].passenger_id));
      }
    } catch (err) {
      toast.error(err.message);
    }
  };

  useEffect(() => {
    if (user) {
      setForm({
        firstName: user.first_name || '',
        lastName: user.last_name || '',
        email: user.email || '',
        phone: user.phone || '',
        preferredPaymentMethod: user.preferred_payment_method || 'credit_card',
      });
    }
    loadAll();
  }, [user]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    try {
      await api.put('/auth/me', form);
      await refreshUser();
      toast.success('Profile updated');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleEnroll = async (e) => {
    e.preventDefault();
    if (!enrollPaxId) return;
    try {
      await api.post('/loyalty/enroll', { passengerId: Number(enrollPaxId) });
      toast.success('Passenger enrolled in loyalty programme');
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4 self-start">
        <h1 className="text-lg font-bold text-slate-900">Profile & Contact Info</h1>
        <form onSubmit={handleSaveProfile} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">First Name</label>
              <input required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Last Name</label>
              <input required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Email</label>
            <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Phone</label>
            <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Preferred Payment Method</label>
            <select value={form.preferredPaymentMethod} onChange={(e) => setForm({ ...form, preferredPaymentMethod: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="credit_card">Credit Card</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="wire">Wire</option>
              <option value="cash">Cash</option>
            </select>
          </div>
          <button type="submit" className="w-full inline-flex items-center justify-center gap-2 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold cursor-pointer">
            <Save className="w-4 h-4" />
            Save Profile
          </button>
        </form>
      </div>

      <div className="lg:col-span-7 space-y-5">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-500" />
              Loyalty Programme (BR20)
            </h2>
            {passengers.length > 0 && (
              <form onSubmit={handleEnroll} className="flex items-center gap-2">
                <select
                  value={enrollPaxId}
                  onChange={(e) => setEnrollPaxId(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                >
                  {passengers.map((p) => (
                    <option key={p.passenger_id} value={p.passenger_id}>
                      {p.first_name} {p.last_name}
                    </option>
                  ))}
                </select>
                <button type="submit" className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold cursor-pointer">
                  <Sparkles className="w-3.5 h-3.5" />
                  Enroll
                </button>
              </form>
            )}
          </div>

          {loyalty.accounts.length === 0 ? (
            <p className="text-sm text-slate-500">No loyalty accounts yet. Enroll one of your saved passengers above.</p>
          ) : (
            <div className="grid sm:grid-cols-2 gap-3">
              {loyalty.accounts.map((acc) => (
                <div key={acc.loyalty_id} className="bg-gradient-to-br from-amber-50 to-white border border-amber-200 rounded-xl p-4">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">{acc.first_name} {acc.last_name}</span>
                    <span className="uppercase text-xs font-bold px-2 py-0.5 rounded-full bg-amber-200 text-amber-900">{acc.tier}</span>
                  </div>
                  <div className="text-2xl font-bold text-slate-900 mt-2">{acc.miles_balance.toLocaleString()} <span className="text-xs font-normal text-slate-500">miles</span></div>
                  <div className="text-xs text-slate-500 mt-1">Joined {formatDateOnly(acc.join_date)}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <h3 className="font-semibold text-slate-900">Miles Ledger (Append-Only)</h3>
          <div className="divide-y divide-slate-100 text-sm">
            {loyalty.transactions.length === 0 ? (
              <p className="text-xs text-slate-500">No loyalty transactions yet.</p>
            ) : (
              loyalty.transactions.map((tx) => (
                <div key={tx.transaction_id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium text-slate-800">{tx.reason}</div>
                    <div className="text-xs text-slate-400">
                      {formatDateOnly(tx.transaction_date)} {tx.flight_number && `· Flight ${tx.flight_number}`}
                    </div>
                  </div>
                  <span className={`font-mono font-bold ${tx.miles_change > 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {tx.miles_change > 0 ? `+${tx.miles_change}` : tx.miles_change}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
