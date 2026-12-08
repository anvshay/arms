import { useEffect, useState } from 'react';
import { Power, UserPlus } from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../components/ToastContext';

export default function AdminUsers() {
  const [users, setUsers] = useState([]);
  const [airports, setAirports] = useState([]);
  const [form, setForm] = useState({
    role: 'staff',
    username: '',
    password: 'Password123!',
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    employeeNumber: '',
    position: 'Check-in Agent',
    airportId: '',
    crewRole: 'cabin_crew',
    licenseNumber: '',
    licenseExpiry: '2029-12-31',
    baseAirportId: '',
    department: 'Operations',
    accessLevel: 2,
  });
  const toast = useToast();

  const load = async () => {
    try {
      const [uRes, aRes] = await Promise.all([api.get('/admin/users'), api.get('/admin/airports')]);
      setUsers(uRes.users || []);
      setAirports(aRes.airports || []);
      if (aRes.airports?.length > 0 && !form.airportId) {
        const firstId = String(aRes.airports[0].airport_id);
        setForm((p) => ({ ...p, airportId: firstId, baseAirportId: firstId }));
      }
    } catch (err) {
      toast.error(err.message);
    }
  };

  useEffect(() => { load(); }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post('/admin/users', form);
      toast.success(`Created ${form.role} user ${form.username} atomically via sp_create_${form.role}_user`);
      setForm((p) => ({ ...p, username: '', firstName: '', lastName: '', email: '', employeeNumber: '', licenseNumber: '' }));
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const toggleActive = async (u) => {
    try {
      await api.put(`/admin/users/${u.user_id}/toggle-active`, {});
      toast.success(`User ${u.username} ${u.is_active ? 'deactivated' : 'activated'}`);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">User & Role Management (BR1)</h1>
        <p className="text-sm text-slate-500">
          Creates <code className="text-xs bg-slate-200 px-1 rounded">user_account</code> + subtype atomically; roles are locked after creation (T1); soft-deactivate only
        </p>
      </div>

      <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h2 className="font-semibold text-slate-900">Create Staff / Crew / Admin User</h2>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs text-slate-500 mb-1">Role *</label>
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
              <option value="staff">Staff</option>
              <option value="crew">Crew</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Username *</label>
            <input required value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">First Name *</label>
            <input required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Last Name *</label>
            <input required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Email *</label>
            <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Password *</label>
            <input type="password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
          </div>

          {form.role === 'staff' && (
            <>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Employee # *</label>
                <input required value={form.employeeNumber} onChange={(e) => setForm({ ...form, employeeNumber: e.target.value })} placeholder="EMP-STF-09" className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Position & Airport *</label>
                <div className="flex gap-1.5">
                  <input required value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" />
                  <select value={form.airportId} onChange={(e) => setForm({ ...form, airportId: e.target.value })} className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
                    {airports.map((a) => <option key={a.airport_id} value={a.airport_id}>{a.iata_code}</option>)}
                  </select>
                </div>
              </div>
            </>
          )}

          {form.role === 'crew' && (
            <>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Crew Role & Licence # *</label>
                <div className="flex gap-1.5">
                  <select value={form.crewRole} onChange={(e) => setForm({ ...form, crewRole: e.target.value })} className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
                    <option value="captain">Captain</option>
                    <option value="first_officer">First Officer</option>
                    <option value="purser">Purser</option>
                    <option value="cabin_crew">Cabin Crew</option>
                  </select>
                  <input required value={form.licenseNumber} onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })} placeholder="LIC-999" className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" />
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Expiry & Base *</label>
                <div className="flex gap-1.5">
                  <input type="date" required value={form.licenseExpiry} onChange={(e) => setForm({ ...form, licenseExpiry: e.target.value })} className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
                  <select value={form.baseAirportId} onChange={(e) => setForm({ ...form, baseAirportId: e.target.value })} className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
                    {airports.map((a) => <option key={a.airport_id} value={a.airport_id}>{a.iata_code}</option>)}
                  </select>
                </div>
              </div>
            </>
          )}

          {form.role === 'admin' && (
            <>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Employee # *</label>
                <input required value={form.employeeNumber} onChange={(e) => setForm({ ...form, employeeNumber: e.target.value })} placeholder="EMP-ADM-09" className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Department & Level</label>
                <div className="flex gap-1.5">
                  <input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" />
                  <input type="number" min="1" max="3" value={form.accessLevel} onChange={(e) => setForm({ ...form, accessLevel: e.target.value })} className="w-16 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
                </div>
              </div>
            </>
          )}
        </div>

        <button type="submit" className="inline-flex items-center gap-1.5 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold px-4 py-2 rounded-lg cursor-pointer">
          <UserPlus className="w-4 h-4" /> Create User
        </button>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="text-left px-4 py-3">User</th>
              <th className="text-left px-4 py-3">Role</th>
              <th className="text-left px-4 py-3">Subtype Detail</th>
              <th className="text-center px-4 py-3">Active</th>
              <th className="text-right px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((u) => (
              <tr key={u.user_id}>
                <td className="px-4 py-3">
                  <div className="font-semibold">{u.first_name} {u.last_name} <span className="font-mono text-xs text-slate-400">@{u.username}</span></div>
                  <div className="text-xs text-slate-500">{u.email}</div>
                </td>
                <td className="px-4 py-3 uppercase text-xs font-bold text-slate-700">{u.user_role}</td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  {u.user_role === 'staff' && `${u.position} (${u.staff_airport})`}
                  {u.user_role === 'crew' && `${u.crew_role} · ${u.license_number} (${u.crew_base})`}
                  {u.user_role === 'admin' && `${u.department || 'Admin'} (L${u.access_level})`}
                  {u.user_role === 'customer' && 'Customer account'}
                </td>
                <td className="px-4 py-3 text-center">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${u.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                    {u.is_active ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    onClick={() => toggleActive(u)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 hover:bg-slate-100 text-xs font-medium cursor-pointer"
                  >
                    <Power className="w-3 h-3" />
                    {u.is_active ? 'Deactivate' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
