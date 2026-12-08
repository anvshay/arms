import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Luggage, Plus } from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../components/ToastContext';
import { StatusBadge } from '../../components/Layout';
import { formatMoney } from '../../utils/format';

export default function Baggage() {
  const [searchParams] = useSearchParams();
  const toast = useToast();

  const [ticketId, setTicketId] = useState(searchParams.get('ticketId') || '');
  const [items, setItems] = useState([]);
  const [weightKg, setWeightKg] = useState('20');
  const [baggageType, setBaggageType] = useState('checked');
  const [tagNumber, setTagNumber] = useState('');

  const loadBaggage = async (id = ticketId) => {
    if (!id) return;
    try {
      const res = await api.get(`/staff/baggage/${id}`);
      setItems(res.baggage || []);
    } catch (err) {
      toast.error(err.message);
    }
  };

  useEffect(() => {
    if (ticketId) loadBaggage(ticketId);
  }, []);

  const handleAdd = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/staff/baggage', {
        ticketId: Number(ticketId),
        tagNumber: tagNumber || undefined,
        weightKg: Number(weightKg),
        baggageType,
      });
      toast.success(
        `Tagged ${res.baggage.tag_number} (${res.baggage.weight_kg} kg). Excess fee: ${formatMoney(res.baggage.excess_fee)}`
      );
      setTagNumber('');
      loadBaggage(ticketId);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleStatusChange = async (baggageId, status) => {
    try {
      await api.put(`/staff/baggage/${baggageId}/status`, { status });
      toast.success(`Baggage #${baggageId} updated to ${status}`);
      loadBaggage(ticketId);
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Baggage Handling (BR16 & BR17)</h1>
        <p className="text-sm text-slate-500">
          Excess fee is computed automatically by trigger T9 at 10.00/kg over the ticket fare class allowance
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Ticket ID</label>
            <input
              type="number"
              value={ticketId}
              onChange={(e) => setTicketId(e.target.value)}
              placeholder="e.g. 3"
              className="w-40 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="button"
            onClick={() => loadBaggage(ticketId)}
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold cursor-pointer"
          >
            Load Ticket Baggage
          </button>
        </div>

        <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-4 border-t border-slate-100 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Weight (kg) *</label>
            <input
              type="number"
              step="0.1"
              min="0.1"
              max="60"
              required
              value={weightKg}
              onChange={(e) => setWeightKg(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Type</label>
            <select
              value={baggageType}
              onChange={(e) => setBaggageType(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="checked">Checked</option>
              <option value="cabin">Cabin</option>
              <option value="special">Special</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Tag Number (optional auto)</label>
            <input
              value={tagNumber}
              onChange={(e) => setTagNumber(e.target.value)}
              placeholder="Auto-generated if blank"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>
          <button
            type="submit"
            disabled={!ticketId}
            className="inline-flex items-center justify-center gap-1.5 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-semibold py-2 px-4 rounded-lg text-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add & Weigh Bag
          </button>
        </form>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="text-left px-4 py-3">Tag</th>
              <th className="text-left px-4 py-3">Type</th>
              <th className="text-right px-4 py-3">Weight</th>
              <th className="text-right px-4 py-3">Excess Fee</th>
              <th className="text-left px-4 py-3">Status</th>
              <th className="text-right px-4 py-3">Update Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  <Luggage className="w-5 h-5 mx-auto mb-1 text-slate-400" />
                  Enter a Ticket ID above to view or log baggage.
                </td>
              </tr>
            ) : (
              items.map((b) => (
                <tr key={b.baggage_id}>
                  <td className="px-4 py-3 font-mono font-semibold">{b.tag_number}</td>
                  <td className="px-4 py-3 capitalize">{b.baggage_type}</td>
                  <td className="px-4 py-3 text-right">{b.weight_kg} kg</td>
                  <td className="px-4 py-3 text-right font-semibold text-amber-700">{formatMoney(b.excess_fee)}</td>
                  <td className="px-4 py-3"><StatusBadge status={b.status} /></td>
                  <td className="px-4 py-3 text-right">
                    <select
                      value={b.status}
                      onChange={(e) => handleStatusChange(b.baggage_id, e.target.value)}
                      className="rounded border border-slate-300 px-2 py-1 text-xs"
                    >
                      <option value="checked_in">checked_in</option>
                      <option value="loaded">loaded</option>
                      <option value="arrived">arrived</option>
                      <option value="collected">collected</option>
                      <option value="lost">lost</option>
                    </select>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
