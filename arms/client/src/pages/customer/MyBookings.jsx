import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Plane, Ticket } from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../components/ToastContext';
import { StatusBadge } from '../../components/Layout';
import { formatDateOnly, formatMoney } from '../../utils/format';

export default function MyBookings() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const toast = useToast();

  useEffect(() => {
    api.get('/bookings')
      .then((d) => setBookings(d.bookings || []))
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Bookings</h1>
          <p className="text-sm text-slate-500">Live summary from <code className="text-xs bg-slate-200/70 px-1.5 py-0.5 rounded">v_booking_summary</code></p>
        </div>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold"
        >
          <Plane className="w-4 h-4" />
          Book New Flight
        </Link>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-500">Loading bookings...</div>
      ) : bookings.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-500">
          You have no bookings yet. Search for a flight to create one.
        </div>
      ) : (
        <div className="grid gap-3">
          {bookings.map((b) => (
            <Link
              key={b.booking_id}
              to={`/customer/bookings/${b.booking_id}`}
              className="bg-white border border-slate-200 hover:border-sky-300 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition shadow-xs"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex items-center gap-1.5 font-mono font-bold text-slate-900 text-base">
                    <Ticket className="w-4 h-4 text-sky-600" />
                    {b.booking_reference}
                  </span>
                  <StatusBadge status={b.status} />
                  <span className="text-xs text-slate-500">Booked {formatDateOnly(b.booking_date)}</span>
                </div>
                <div className="flex flex-wrap gap-2 text-xs text-slate-600">
                  <span>{b.live_tickets} active ticket(s)</span>
                  {(b.flights || []).map((f, i) => (
                    <span key={i} className="bg-slate-100 px-2 py-0.5 rounded font-medium">
                      {f.flight_number}: {f.origin} → {f.destination}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-6">
                <div className="text-right text-sm">
                  <div className="text-xs text-slate-500">Total / Paid</div>
                  <div className="font-semibold text-slate-900">
                    {formatMoney(b.total_amount, b.currency_code)} / <span className="text-emerald-700">{formatMoney(b.amount_paid, b.currency_code)}</span>
                  </div>
                  {Number(b.outstanding_amount) > 0 && (
                    <div className="text-xs font-semibold text-amber-700">
                      Due: {formatMoney(b.outstanding_amount, b.currency_code)}
                    </div>
                  )}
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
