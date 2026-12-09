import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Armchair, CheckCircle, Luggage, Search } from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../components/ToastContext';
import { StatusBadge } from '../../components/Layout';
import { formatFlightTime, formatMoney } from '../../utils/format';

export default function BookingLookup() {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const toast = useToast();
  const navigate = useNavigate();

  // Loads the bookings matching `ref` (booking reference or passport); `bookingId` picks one of several.
  const load = async (ref, bookingId) => {
    setLoading(true);
    try {
      const suffix = bookingId ? `?bookingId=${bookingId}` : '';
      const data = await api.get(`/staff/booking/${encodeURIComponent(ref)}${suffix}`);
      setResult({ ...data, ref });
    } catch (err) {
      setResult(null);
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const search = (e) => {
    e?.preventDefault();
    if (query.trim()) load(query.trim());
  };

  const handleBoard = async (ticketId) => {
    try {
      await api.post('/staff/board', { ticketId });
      toast.success(`Ticket #${ticketId} marked as boarded`);
      await load(result.ref, result.booking.booking_id);
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Booking Lookup</h1>
        <p className="text-sm text-slate-500">Find a booking by 8-character reference or passenger passport number</p>
      </div>

      <form onSubmit={search} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row gap-3">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Enter Booking Reference or Passport (e.g. PK881001)..."
          className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
        />
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold cursor-pointer"
        >
          <Search className="w-4 h-4" />
          <span>{loading ? 'Searching...' : 'Lookup'}</span>
        </button>
      </form>

      {result && result.matches?.length > 1 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
          <div className="text-sm font-semibold text-amber-900 mb-2">
            {result.matches.length} bookings match “{result.ref}” — pick one
          </div>
          <div className="flex flex-wrap gap-2">
            {result.matches.map((m) => {
              const active = m.booking_id === result.booking.booking_id;
              return (
                <button
                  key={m.booking_id}
                  type="button"
                  onClick={() => load(result.ref, m.booking_id)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-mono font-semibold cursor-pointer ${
                    active ? 'bg-amber-600 border-amber-700 text-white' : 'bg-white border-amber-300 text-amber-900 hover:bg-amber-100'
                  }`}
                >
                  {m.booking_reference} · {m.status}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {result && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-lg font-bold text-slate-900">{result.booking.booking_reference}</span>
                <StatusBadge status={result.booking.status} />
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {result.booking.contact_email} {result.booking.contact_phone && `· ${result.booking.contact_phone}`}
              </div>
            </div>
            <div className="flex gap-5 text-sm">
              <div>
                <div className="text-xs text-slate-500">Total</div>
                <div className="font-bold">{formatMoney(result.booking.total_amount, result.booking.currency_code)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Paid</div>
                <div className="font-bold text-emerald-700">{formatMoney(result.booking.amount_paid, result.booking.currency_code)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Outstanding</div>
                <div className="font-bold text-amber-700">{formatMoney(result.booking.outstanding_amount, result.booking.currency_code)}</div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {result.tickets.map((t) => (
              <div key={t.ticket_id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">#{t.ticket_id} — {t.first_name} {t.last_name}</span>
                    <span className="text-xs font-mono text-slate-500">{t.passport_number}</span>
                    <StatusBadge status={t.ticket_status} />
                    <StatusBadge status={t.check_in_status} />
                    <StatusBadge status={t.boarding_status} />
                    {t.seat_number && <span className="text-xs font-mono bg-sky-50 text-sky-800 px-2 py-0.5 rounded font-semibold">Seat {t.seat_number}</span>}
                  </div>
                  <div className="text-xs text-slate-600">
                    Flight <strong>{t.flight_number}</strong> ({t.origin_code} → {t.dest_code}) · {formatFlightTime(t.scheduled_departure, t.origin_timezone)} · {t.fare_class_name} ({t.baggage_allowance_kg}kg)
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => navigate(`/staff/checkin?ticketId=${t.ticket_id}&flightId=${t.flight_id}`)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Armchair className="w-3.5 h-3.5" />
                    Check-In
                  </button>
                  <button
                    onClick={() => navigate(`/staff/baggage?ticketId=${t.ticket_id}`)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Luggage className="w-3.5 h-3.5" />
                    Baggage
                  </button>
                  <button
                    onClick={() => handleBoard(t.ticket_id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <CheckCircle className="w-3.5 h-3.5" />
                    Board
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
