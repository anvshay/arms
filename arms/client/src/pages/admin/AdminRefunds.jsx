import { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../components/ToastContext';
import { StatusBadge } from '../../components/Layout';
import { formatDateOnly, formatMoney } from '../../utils/format';

export default function AdminRefunds() {
  const [refunds, setRefunds] = useState([]);
  const [reasons, setReasons] = useState({});
  const toast = useToast();

  const load = () => {
    api.get('/admin/refunds').then((d) => setRefunds(d.refunds || [])).catch((e) => toast.error(e.message));
  };

  useEffect(() => { load(); }, []);

  const decide = async (refundId, approve) => {
    try {
      await api.post(`/admin/refunds/${refundId}/decision`, {
        approve,
        rejectionReason: approve ? null : reasons[refundId] || '',
      });
      toast.success(approve ? `Refund #${refundId} processed` : `Refund #${refundId} rejected`);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Refund Oversight</h1>
        <p className="text-sm text-slate-500">All refund requests across every status, including airline auto-refunds and processor audit trail</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="text-left px-4 py-3">ID / Booking</th>
              <th className="text-left px-4 py-3">Passenger / Flight</th>
              <th className="text-left px-4 py-3">Type</th>
              <th className="text-right px-4 py-3">Refund Amount</th>
              <th className="text-left px-4 py-3">Status</th>
              <th className="text-left px-4 py-3">Processed By</th>
              <th className="text-right px-4 py-3">Decision</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {refunds.map((r) => (
              <tr key={r.refund_id}>
                <td className="px-4 py-3">
                  <div className="font-bold">#{r.refund_id}</div>
                  <div className="text-xs font-mono text-slate-500">{r.booking_reference}</div>
                </td>
                <td className="px-4 py-3">
                  <div className="font-medium">{r.passenger_name}</div>
                  <div className="text-xs text-slate-500">{r.flight_number} · {formatDateOnly(r.requested_at)}</div>
                </td>
                <td className="px-4 py-3 capitalize text-xs">{r.refund_type.replace('_', ' ')}</td>
                <td className="px-4 py-3 text-right font-mono">
                  <div className="font-semibold text-emerald-700">{formatMoney(r.refund_amount)}</div>
                  <div className="text-[11px] text-slate-400">Fee {formatMoney(r.cancellation_fee)}</div>
                </td>
                <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  {r.staff_processor || r.admin_processor || (r.refund_type === 'flight_cancelled' ? 'System (BR14)' : '—')}
                  {r.rejection_reason && <div className="text-rose-700 italic">{r.rejection_reason}</div>}
                </td>
                <td className="px-4 py-3 text-right">
                  {r.status === 'requested' && (
                    <div className="flex items-center justify-end gap-1.5">
                      <input
                        value={reasons[r.refund_id] || ''}
                        onChange={(e) => setReasons({ ...reasons, [r.refund_id]: e.target.value })}
                        placeholder="Rejection reason"
                        className="rounded border border-slate-300 px-2 py-1 text-xs w-36"
                      />
                      <button onClick={() => decide(r.refund_id, true)} className="p-1.5 rounded bg-emerald-600 text-white cursor-pointer" title="Approve"><Check className="w-3.5 h-3.5" /></button>
                      <button onClick={() => decide(r.refund_id, false)} className="p-1.5 rounded bg-rose-600 text-white cursor-pointer" title="Reject"><X className="w-3.5 h-3.5" /></button>
                    </div>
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
