import { useEffect, useState } from 'react';
import { Trash2, UserPlus } from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../components/ToastContext';
import { StatusBadge } from '../../components/Layout';
import { formatDateOnly, formatFlightTime } from '../../utils/format';

export default function AdminCrew() {
  const [flights, setFlights] = useState([]);
  const [selectedFlightId, setSelectedFlightId] = useState('');
  const [detail, setDetail] = useState(null);
  const [crewId, setCrewId] = useState('');
  const [dutyRole, setDutyRole] = useState('captain');
  const toast = useToast();

  useEffect(() => {
    api.get('/admin/flights').then((d) => {
      const list = d.flights || [];
      setFlights(list);
      const lowCrew = list.find((f) => f.shortfall > 0 && !['cancelled', 'arrived'].includes(f.status));
      if (lowCrew) setSelectedFlightId(String(lowCrew.flight_id));
      else if (list.length > 0) setSelectedFlightId(String(list[0].flight_id));
    }).catch((e) => toast.error(e.message));
  }, []);

  const loadFlightCrew = async (fId = selectedFlightId) => {
    if (!fId) return;
    try {
      const data = await api.get(`/admin/flights/${fId}/crew`);
      setDetail(data);
      if (data.allCrew?.length > 0 && !crewId) {
        setCrewId(String(data.allCrew[0].crew_id));
        setDutyRole(data.allCrew[0].crew_role);
      }
    } catch (err) {
      toast.error(err.message);
    }
  };

  useEffect(() => {
    if (selectedFlightId) loadFlightCrew(selectedFlightId);
  }, [selectedFlightId]);

  const handleAssign = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/admin/flights/${selectedFlightId}/crew`, {
        crewId: Number(crewId),
        dutyRole,
      });
      toast.success('Crew member assigned');
      loadFlightCrew(selectedFlightId);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleUnassign = async (cId) => {
    try {
      await api.del(`/admin/flights/${selectedFlightId}/crew/${cId}`);
      toast.success('Crew member removed from flight');
      loadFlightCrew(selectedFlightId);
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Crew Assignment (BR18 & BR19)</h1>
        <p className="text-sm text-slate-500">
          Assigning crew with expired licences or overlapping flights is rejected by trigger T10
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Select Flight</label>
          <select
            value={selectedFlightId}
            onChange={(e) => setSelectedFlightId(e.target.value)}
            className="w-full sm:w-96 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {flights.map((f) => (
              <option key={f.flight_id} value={f.flight_id}>
                {f.flight_number} ({f.origin_code}→{f.dest_code}) · {f.crew_assigned}/{f.min_crew_required} crew [{f.status}]
              </option>
            ))}
          </select>
        </div>

        {detail && (
          <form onSubmit={handleAssign} className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100 items-end">
            <div className="sm:col-span-2">
              <label className="block text-xs text-slate-500 mb-1">Crew Member (eligible & expired shown for testing)</label>
              <select
                value={crewId}
                onChange={(e) => {
                  setCrewId(e.target.value);
                  const found = detail.allCrew.find((c) => String(c.crew_id) === e.target.value);
                  if (found) setDutyRole(found.crew_role);
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {detail.allCrew.map((c) => (
                  <option key={c.crew_id} value={c.crew_id}>
                    {c.first_name} {c.last_name} ({c.crew_role}) · exp {formatDateOnly(c.license_expiry)} {c.is_eligible ? '✓' : '⚠ EXPIRED/INACTIVE'}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Duty Role</label>
              <select value={dutyRole} onChange={(e) => setDutyRole(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                <option value="captain">Captain</option>
                <option value="first_officer">First Officer</option>
                <option value="purser">Purser</option>
                <option value="cabin_crew">Cabin Crew</option>
              </select>
            </div>
            <button type="submit" className="inline-flex items-center justify-center gap-1.5 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold py-2.5 px-4 rounded-lg cursor-pointer">
              <UserPlus className="w-4 h-4" />
              Assign Crew
            </button>
          </form>
        )}
      </div>

      {detail && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <span className="font-semibold text-sm">
              Assigned Roster for {detail.flight.flight_number} ({detail.assigned.length} / {detail.flight.min_crew_required} required)
            </span>
            <StatusBadge status={detail.flight.status} />
          </div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="text-left px-4 py-2.5">Crew Member</th>
                <th className="text-left px-4 py-2.5">Duty Role</th>
                <th className="text-left px-4 py-2.5">Licence Expiry</th>
                <th className="text-left px-4 py-2.5">Report Time</th>
                <th className="text-right px-4 py-2.5">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {detail.assigned.length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-500">No crew assigned yet.</td></tr>
              ) : (
                detail.assigned.map((a) => (
                  <tr key={a.crew_id}>
                    <td className="px-4 py-2.5 font-medium">{a.first_name} {a.last_name}</td>
                    <td className="px-4 py-2.5 capitalize">{a.duty_role.replace('_', ' ')}</td>
                    <td className="px-4 py-2.5 text-xs">{formatDateOnly(a.license_expiry)}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-500">{formatFlightTime(a.report_time)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <button onClick={() => handleUnassign(a.crew_id)} className="p-1.5 text-rose-600 hover:bg-rose-50 rounded cursor-pointer">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
