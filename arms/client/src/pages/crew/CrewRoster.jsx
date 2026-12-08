import { useEffect, useState } from 'react';
import { AlertTriangle, Calendar, ShieldCheck } from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../components/ToastContext';
import { StatusBadge } from '../../components/Layout';
import { formatDateOnly, formatFlightTime } from '../../utils/format';

export default function CrewRoster() {
  const [data, setData] = useState({ profile: null, assignments: [] });
  const [loading, setLoading] = useState(true);
  const toast = useToast();

  useEffect(() => {
    api.get('/crew/roster')
      .then((d) => setData(d))
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="p-8 text-center text-slate-500">Loading crew roster...</div>;

  const { profile, assignments } = data;
  const expiryDate = profile?.license_expiry ? new Date(profile.license_expiry) : null;
  const daysLeft = expiryDate ? Math.ceil((expiryDate - new Date()) / (1000 * 60 * 60 * 24)) : null;
  const licenceWarning = daysLeft !== null && daysLeft <= 30;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Crew Flight Roster</h1>
        <p className="text-sm text-slate-500">Assigned flights, report times, and licence status</p>
      </div>

      {profile && (
        <div className={`rounded-xl border p-5 flex flex-wrap items-center justify-between gap-4 ${licenceWarning ? 'bg-amber-50 border-amber-300' : 'bg-white border-slate-200'}`}>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900">{profile.first_name} {profile.last_name}</h2>
              <StatusBadge status={profile.status} />
            </div>
            <p className="text-xs text-slate-600 mt-1 capitalize">
              Role: <strong>{profile.crew_role.replace('_', ' ')}</strong> · Base: <strong>{profile.base_airport_code}</strong> ({profile.base_airport_city}) · Licence: <span className="font-mono">{profile.license_number}</span>
            </p>
          </div>
          <div className="flex items-center gap-2 text-sm">
            {licenceWarning ? (
              <span className="inline-flex items-center gap-1.5 text-amber-900 font-semibold bg-amber-200/70 px-3 py-1.5 rounded-lg">
                <AlertTriangle className="w-4 h-4" />
                {daysLeft <= 0 ? `Licence expired (${formatDateOnly(profile.license_expiry)})` : `Licence expires in ${daysLeft} days`}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-emerald-800 font-semibold bg-emerald-100 px-3 py-1.5 rounded-lg">
                <ShieldCheck className="w-4 h-4" />
                Licence valid until {formatDateOnly(profile.license_expiry)}
              </span>
            )}
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="text-left px-4 py-3">Flight</th>
              <th className="text-left px-4 py-3">Route</th>
              <th className="text-left px-4 py-3">Report Time</th>
              <th className="text-left px-4 py-3">Departure</th>
              <th className="text-left px-4 py-3">Duty Role</th>
              <th className="text-left px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {assignments.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  <Calendar className="w-5 h-5 mx-auto mb-1 text-slate-400" />
                  No flights currently assigned to your roster.
                </td>
              </tr>
            ) : (
              assignments.map((a) => (
                <tr key={a.flight_id}>
                  <td className="px-4 py-3">
                    <div className="font-mono font-bold text-slate-900">{a.flight_number}</div>
                    <div className="text-xs text-slate-500">{a.aircraft_model} ({a.registration_number})</div>
                  </td>
                  <td className="px-4 py-3 font-medium">{a.origin_code} → {a.dest_code}</td>
                  <td className="px-4 py-3 text-xs font-medium text-indigo-700">
                    {formatFlightTime(a.report_time, a.origin_timezone)}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {formatFlightTime(a.scheduled_departure, a.origin_timezone)}
                  </td>
                  <td className="px-4 py-3 capitalize">{a.duty_role.replace('_', ' ')}</td>
                  <td className="px-4 py-3"><StatusBadge status={a.status} /></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
