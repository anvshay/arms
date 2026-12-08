import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CreditCard, MessageSquarePlus, RotateCcw } from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../components/ToastContext';
import { StatusBadge } from '../../components/Layout';
import { formatFlightTime, formatMoney } from '../../utils/format';

export default function BookingDetail() {
  const { id } = useParams();
  const toast = useToast();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('credit_card');
  const [simulateFail, setSimulateFail] = useState(false);

  const [refundModal, setRefundModal] = useState(null); // { ticket, quote }
  const [refundReason, setRefundReason] = useState('');

  const [reqTicketId, setReqTicketId] = useState('');
  const [reqType, setReqType] = useState('special_meal');
  const [reqNotes, setReqNotes] = useState('');

  const load = async () => {
    try {
      const res = await api.get(`/bookings/${id}`);
      setData(res);
      setPayAmount(res.booking.outstanding_amount);
      if (res.tickets?.length > 0 && !reqTicketId) {
        setReqTicketId(String(res.tickets[0].ticket_id));
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [id]);

  const handlePay = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/bookings/${id}/payments`, {
        amount: Number(payAmount),
        method: payMethod,
        simulateFail,
      });
      toast.success(simulateFail ? 'Simulated failed payment recorded' : 'Payment completed');
      setSimulateFail(false);
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openRefundDialog = async (ticket) => {
    try {
      const res = await api.get(`/refunds/quote/${ticket.ticket_id}`);
      setRefundModal({ ticket, quote: res.quote });
      setRefundReason('');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const submitRefund = async () => {
    try {
      await api.post('/refunds', {
        ticketId: refundModal.ticket.ticket_id,
        refundType: 'voluntary',
        reason: refundReason || 'Customer requested cancellation',
      });
      toast.success('Refund request submitted for staff review');
      setRefundModal(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleAddSpecialRequest = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/bookings/${id}/special-requests`, {
        ticketId: Number(reqTicketId),
        requestType: reqType,
        notes: reqNotes,
      });
      toast.success('Special request added');
      setReqNotes('');
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (loading) return <div className="p-8 text-center text-slate-500">Loading booking...</div>;
  if (!data) return <div className="p-8 text-center text-slate-500">Booking not found.</div>;

  const { booking, tickets, payments, specialRequests } = data;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Link to="/customer/bookings" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
          <ArrowLeft className="w-4 h-4" />
          Back to My Bookings
        </Link>
      </div>

      {/* Booking Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold font-mono text-slate-900">{booking.booking_reference}</h1>
            <StatusBadge status={booking.status} />
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Contact: {booking.contact_email} {booking.contact_phone && `· ${booking.contact_phone}`}
          </p>
        </div>

        <div className="flex gap-6 text-sm">
          <div>
            <div className="text-xs text-slate-500">Total</div>
            <div className="font-bold">{formatMoney(booking.total_amount, booking.currency_code)}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Paid</div>
            <div className="font-bold text-emerald-700">{formatMoney(booking.amount_paid, booking.currency_code)}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Outstanding</div>
            <div className="font-bold text-amber-700">{formatMoney(booking.outstanding_amount, booking.currency_code)}</div>
          </div>
        </div>
      </div>

      {/* Tickets */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Tickets</h2>
        <div className="space-y-3">
          {tickets.map((t) => (
            <div key={t.ticket_id} className="border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-900">{t.first_name} {t.last_name}</span>
                  <span className="text-xs text-slate-500 font-mono">({t.passport_number})</span>
                  <StatusBadge status={t.ticket_status} />
                  <StatusBadge status={t.check_in_status} />
                  {t.seat_number && <span className="text-xs font-mono bg-slate-100 px-2 py-0.5 rounded">Seat {t.seat_number}</span>}
                </div>
                <div className="text-xs text-slate-600">
                  <strong>{t.flight_number}</strong> · {t.origin_code} → {t.dest_code} · Departs {formatFlightTime(t.scheduled_departure, t.origin_timezone)}
                </div>
                <div className="text-xs text-slate-500">
                  Fare Class: <strong>{t.fare_class_name}</strong> ({t.is_refundable ? 'Refundable' : 'Non-refundable'}) · {formatMoney(t.fare_amount, booking.currency_code)}
                </div>
                {t.refund_status && (
                  <div className="text-xs text-teal-800 bg-teal-50 border border-teal-200 rounded px-2.5 py-1 inline-block mt-1">
                    Refund #{t.refund_id}: <strong className="uppercase">{t.refund_status}</strong> — Refund {formatMoney(t.refund_amount)}
                    {t.rejection_reason && ` (${t.rejection_reason})`}
                  </div>
                )}
              </div>

              {t.ticket_status === 'active' && !t.refund_id && (
                <button
                  onClick={() => openRefundDialog(t)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold cursor-pointer self-start sm:self-center"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Request Refund
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Payments & Balance */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-sky-600" />
            Payments
          </h2>

          {booking.status !== 'cancelled' && Number(booking.outstanding_amount) > 0 && (
            <form onSubmit={handlePay} className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="text-xs font-semibold text-slate-700">Pay Remaining Balance</div>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                />
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                >
                  <option value="credit_card">Credit Card</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="wire">Wire</option>
                  <option value="cash">Cash</option>
                </select>
              </div>
              <label className="flex items-center gap-2 text-xs text-amber-800 cursor-pointer">
                <input type="checkbox" checked={simulateFail} onChange={(e) => setSimulateFail(e.target.checked)} />
                <span>Simulate failed payment (<code className="bg-amber-100 px-1 rounded">p_status='failed'</code>)</span>
              </label>
              <button
                type="submit"
                className="w-full py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
              >
                Submit Payment
              </button>
            </form>
          )}

          <div className="divide-y divide-slate-100 text-sm">
            {payments.length === 0 ? (
              <p className="text-xs text-slate-500">No payments recorded yet.</p>
            ) : (
              payments.map((p) => (
                <div key={p.payment_id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium text-slate-800">
                      {formatMoney(p.amount, p.currency_code)} · <span className="capitalize">{p.payment_method.replace('_', ' ')}</span>
                    </div>
                    <div className="text-xs text-slate-400 font-mono">
                      Inst #{p.installment_number} · {p.transaction_reference || 'No ref'}
                    </div>
                  </div>
                  <StatusBadge status={p.payment_status} />
                </div>
              ))
            )}
          </div>
        </div>

        {/* Special Requests */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <MessageSquarePlus className="w-4 h-4 text-sky-600" />
            Special Requests
          </h2>

          {tickets.some((t) => t.ticket_status === 'active') && (
            <form onSubmit={handleAddSpecialRequest} className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={reqTicketId}
                  onChange={(e) => setReqTicketId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  {tickets.map((t) => (
                    <option key={t.ticket_id} value={t.ticket_id}>
                      {t.first_name} {t.last_name} ({t.flight_number})
                    </option>
                  ))}
                </select>
                <select
                  value={reqType}
                  onChange={(e) => setReqType(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="special_meal">Special Meal</option>
                  <option value="wheelchair">Wheelchair</option>
                  <option value="extra_legroom">Extra Legroom</option>
                  <option value="unaccompanied_minor">Unaccompanied Minor</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <input
                value={reqNotes}
                onChange={(e) => setReqNotes(e.target.value)}
                placeholder="Notes (e.g. Vegetarian meal)"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <button type="submit" className="w-full py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer">
                Add Request
              </button>
            </form>
          )}

          <div className="divide-y divide-slate-100 text-sm">
            {specialRequests.length === 0 ? (
              <p className="text-xs text-slate-500">No special requests logged.</p>
            ) : (
              specialRequests.map((sr) => (
                <div key={sr.request_id} className="py-2">
                  <div className="font-medium capitalize text-slate-800">{sr.request_type.replace('_', ' ')} (Ticket #{sr.ticket_id})</div>
                  {sr.notes && <div className="text-xs text-slate-500">{sr.notes}</div>}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Refund Quote Confirmation Dialog */}
      {refundModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Refund Quote Preview</h3>
            <p className="text-xs text-slate-500">
              Calculated by <code className="bg-slate-100 px-1 rounded">fn_refund_quote</code> for {refundModal.ticket.first_name} {refundModal.ticket.last_name} ({refundModal.ticket.flight_number})
            </p>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Hours before departure</span>
                <span className="font-medium">{refundModal.quote.hours_to_departure} h</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Original Fare</span>
                <span className="font-medium">{formatMoney(refundModal.quote.original_amount)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Policy Tier</span>
                <span className="font-medium">{refundModal.quote.refund_percentage}% (fee {formatMoney(refundModal.quote.flat_fee)})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Cancellation Fee</span>
                <span className="font-medium text-rose-700">{formatMoney(refundModal.quote.cancellation_fee)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 font-bold">
                <span>Estimated Refund</span>
                <span className="text-emerald-700">{formatMoney(refundModal.quote.refund_amount)}</span>
              </div>
              <div className="text-xs text-slate-500 pt-1">{refundModal.quote.note}</div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Reason for refund</label>
              <input
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="e.g. Change of travel plans"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRefundModal(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={submitRefund}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                Submit Refund Request
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
