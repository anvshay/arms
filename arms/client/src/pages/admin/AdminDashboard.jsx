import { useEffect, useState } from 'react';
import { BarChart3, DollarSign, Users } from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../components/ToastContext';
import { StatusBadge } from '../../components/Layout';
import { formatFlightTime, formatMoney } from '../../utils/format';

export default function AdminDashboard() {
  const [loadFactor, setLoadFactor] = useState([]);
  const [revenue, setRevenue] = useState([]);
  const [staffing, setStaffing] = useState([]);
  const [shortfallOnly, setShortfallOnly] = useState(true);
  const toast = useToast();

  useEffect(() => {
    Promise.all([
      api.get('/reports/load-factor'),
      api.get('/reports/revenue'),
      api.get(`/reports/staffing?shortfallOnly=${shortfallOnly}`),
    ])
      .then(([lf, rev, st]) => {
        setLoadFactor(lf.rows || []);
        setRevenue(rev.rows || []);
        setStaffing(st.rows || []);
      })
      .catch((e) => toast.error(e.message));
  }, [shortfallOnly]);

  const maxRev = Math.max(
    1,
    ...revenue.map((r) => Math.max(Number(r.advance_revenue || 0), Number(r.realised_revenue || 0)))
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Admin Reports & Operations Dashboard</h1>
        <p className="text-sm text-slate-500">
          Powered by <code className="text-xs bg-slate-200 px-1 rounded">v_flight_load_factor</code>,{' '}
          <code className="text-xs bg-slate-200 px-1 rounded">v_revenue_summary</code>, and{' '}
          <code className="text-xs bg-slate-200 px-1 rounded">v_crew_staffing</code>
        </p>
      </div>

      {/* 1. Load Factor Chart & Table */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2 font-semibold text-slate-900">
          <BarChart3 className="w-5 h-5 text-sky-600" />
          <h2>Flight Load Factor (%)</h2>
        </div>

        <div className="space-y-2">
          {loadFactor.slice(0, 8).map((r) => (
            <div key={r.flight_id} className="grid grid-cols-12 items-center gap-3 text-xs">
              <div className="col-span-3 sm:col-span-2 font-mono font-semibold text-slate-800">
                {r.flight_number} ({r.origin}→{r.destination})
              </div>
              <div className="col-span-7 sm:col-span-8 bg-slate-100 rounded-full h-4 overflow-hidden">
                <div
                  className="bg-sky-600 h-full rounded-full transition-all"
                  style={{ width: `${Math.min(100, Number(r.load_factor_pct || 0))}%` }}
                />
              </div>
              <div className="col-span-2 text-right font-semibold text-slate-700">
                {r.load_factor_pct}% ({r.tickets_sold}/{r.capacity})
              </div>
            </div>
          ))}
        </div>

        <div className="overflow-x-auto pt-2">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 uppercase text-slate-500">
              <tr>
                <th className="text-left px-3 py-2">Flight</th>
                <th className="text-left px-3 py-2">Route</th>
                <th className="text-left px-3 py-2">Departure</th>
                <th className="text-right px-3 py-2">Sold</th>
                <th className="text-right px-3 py-2">Capacity</th>
                <th className="text-right px-3 py-2">Load Factor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loadFactor.map((r) => (
                <tr key={r.flight_id}>
                  <td className="px-3 py-2 font-mono font-semibold">{r.flight_number}</td>
                  <td className="px-3 py-2">{r.origin} → {r.destination}</td>
                  <td className="px-3 py-2 text-slate-500">{formatFlightTime(r.scheduled_departure)}</td>
                  <td className="px-3 py-2 text-right">{r.tickets_sold}</td>
                  <td className="px-3 py-2 text-right">{r.capacity}</td>
                  <td className="px-3 py-2 text-right font-semibold">{r.load_factor_pct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. Advance vs Realised Revenue Chart & Table */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <DollarSign className="w-5 h-5 text-emerald-600" />
            <h2>Advance vs Realised Revenue</h2>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-500" /> Advance</span>
            <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-emerald-600" /> Realised</span>
          </div>
        </div>

        <div className="space-y-2.5">
          {revenue.slice(0, 8).map((r) => {
            const advPct = Math.round((Number(r.advance_revenue || 0) / maxRev) * 100);
            const realPct = Math.round((Number(r.realised_revenue || 0) / maxRev) * 100);
            return (
              <div key={r.flight_id} className="grid grid-cols-12 items-center gap-3 text-xs">
                <div className="col-span-3 sm:col-span-2 font-mono font-semibold">{r.flight_number}</div>
                <div className="col-span-6 sm:col-span-7 space-y-1">
                  <div className="bg-slate-100 rounded h-2.5 overflow-hidden">
                    <div className="bg-amber-500 h-full" style={{ width: `${advPct}%` }} />
                  </div>
                  <div className="bg-slate-100 rounded h-2.5 overflow-hidden">
                    <div className="bg-emerald-600 h-full" style={{ width: `${realPct}%` }} />
                  </div>
                </div>
                <div className="col-span-3 text-right font-mono text-[11px]">
                  <div className="text-amber-700">Adv: {formatMoney(r.advance_revenue)}</div>
                  <div className="text-emerald-700">Real: {formatMoney(r.realised_revenue)}</div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="overflow-x-auto pt-2">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 uppercase text-slate-500">
              <tr>
                <th className="text-left px-3 py-2">Flight</th>
                <th className="text-left px-3 py-2">Status</th>
                <th className="text-right px-3 py-2">Advance Revenue</th>
                <th className="text-right px-3 py-2">Realised Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {revenue.map((r) => (
                <tr key={r.flight_id}>
                  <td className="px-3 py-2 font-mono font-semibold">{r.flight_number}</td>
                  <td className="px-3 py-2"><StatusBadge status={r.flight_status} /></td>
                  <td className="px-3 py-2 text-right font-mono text-amber-700">{formatMoney(r.advance_revenue)}</td>
                  <td className="px-3 py-2 text-right font-mono text-emerald-700">{formatMoney(r.realised_revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 3. Crew Staffing Shortfalls */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Users className="w-5 h-5 text-rose-600" />
            <h2>Crew Staffing & Shortfalls</h2>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input type="checkbox" checked={shortfallOnly} onChange={(e) => setShortfallOnly(e.target.checked)} />
            <span>Show shortfall &gt; 0 only</span>
          </label>
        </div>

        <div className="space-y-2">
          {staffing.map((s) => {
            const pct = Math.min(100, Math.round((Number(s.crew_assigned) / Math.max(1, Number(s.min_crew_required))) * 100));
            return (
              <div key={s.flight_id} className="grid grid-cols-12 items-center gap-3 text-xs">
                <div className="col-span-3 sm:col-span-2 font-mono font-semibold">{s.flight_number}</div>
                <div className="col-span-6 sm:col-span-8 bg-slate-100 rounded-full h-3.5 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${Number(s.shortfall) > 0 ? 'bg-rose-500' : 'bg-emerald-600'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="col-span-3 sm:col-span-2 text-right font-semibold">
                  {s.crew_assigned}/{s.min_crew_required} (shortfall {s.shortfall})
                </div>
              </div>
            );
          })}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 uppercase text-slate-500">
              <tr>
                <th className="text-left px-3 py-2">Flight</th>
                <th className="text-left px-3 py-2">Departure</th>
                <th className="text-right px-3 py-2">Required</th>
                <th className="text-right px-3 py-2">Assigned</th>
                <th className="text-right px-3 py-2">Shortfall</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {staffing.length === 0 ? (
                <tr><td colSpan={5} className="px-3 py-4 text-center text-slate-500">No crew shortfalls!</td></tr>
              ) : (
                staffing.map((s) => (
                  <tr key={s.flight_id}>
                    <td className="px-3 py-2 font-mono font-semibold">{s.flight_number}</td>
                    <td className="px-3 py-2 text-slate-500">{formatFlightTime(s.scheduled_departure)}</td>
                    <td className="px-3 py-2 text-right">{s.min_crew_required}</td>
                    <td className="px-3 py-2 text-right">{s.crew_assigned}</td>
                    <td className="px-3 py-2 text-right font-bold text-rose-700">{s.shortfall}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
