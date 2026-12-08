import { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../components/ToastContext';
import { formatDateOnly, formatMoney } from '../../utils/format';

export default function RefundQueue() {
  const [refunds, setRefunds] = useState([]);
  const [reasons, setReasons] = useState({});
  const toast = useToast();

  const load = () => {
    api.get('/staff/refunds')
      .then((d) => setRefunds(d.refunds || []))
      .catch((e) => toast.error(e.message));
  };

  useEffect(() => {
    load();
  }, []);

  const decide = async (refundId, approve) => {
    try {
      await api.post(`/staff/refunds/${refundId}/decision`, {
        approve,
        rejectionReason: approve ? null : reasons[refundId] || '',
      });
      toast.success(approve ? `Refund #${refundId} approved & processed` : `Refund #${refundId} rejected`);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Pending Refund Queue</h1>
        <p className="text-sm text-slate-500">
          Backed by <code className="text-xs bg-slate-200 px-1 rounded">v_pending_refunds</code> and <code className="text-xs bg-slate-200 px-1 rounded">sp_process_refund</code> (rejections require a reason per BR15)
        </p>
      </div>

      {refunds.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-500">
          No pending refund requests awaiting review.
        </div>
      ) : (
        <div className="grid gap-3">
          {refunds.map((r) => (
            <div key={r.refund_id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-900">Refund #{r.refund_id}</span>
                  <span className="font-mono text-xs bg-slate-100 px-2 py-0.5 rounded">{r.booking_reference}</span>
                  <span className="text-xs bg-amber-100 text-amber-800 px-2 py-0.5 rounded capitalize font-semibold">
                    {r.refund_type.replace('_', ' ')}
                  </span>
                </div>
                <div className="text-sm text-slate-700">
                  {r.passenger_name} · Flight <strong>{r.flight_number}</strong> ({formatDateOnly(r.scheduled_departure)})
                </div>
                <div className="text-xs text-slate-500">
                  Original: {formatMoney(r.original_amount)} · Fee: {formatMoney(r.cancellation_fee)} ·{' '}
                  <strong className="text-emerald-700">Refund: {formatMoney(r.refund_amount)}</strong>
                </div>
                {r.reason && <div className="text-xs text-slate-500 italic">"{r.reason}"</div>}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={reasons[r.refund_id] || ''}
                  onChange={(e) => setReasons({ ...reasons, [r.refund_id]: e.target.value })}
                  placeholder="Rejection reason (if rejecting)"
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs w-52"
                />
                <button
                  onClick={() => decide(r.refund_id, true)}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Approve
                </button>
                <button
                  onClick={() => decide(r.refund_id, false)}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
