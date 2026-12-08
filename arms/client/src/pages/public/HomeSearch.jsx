import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plane, Search, ArrowRight, Clock, Users } from 'lucide-react';
import { api } from '../../api';
import { useAuth } from '../../AuthContext';
import { useToast } from '../../components/ToastContext';
import { StatusBadge } from '../../components/Layout';
import { formatFlightTime, formatMoney } from '../../utils/format';

export default function HomeSearch() {
  const [airports, setAirports] = useState([]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [date, setDate] = useState('');
  const [flights, setFlights] = useState([]);
  const [loading, setLoading] = useState(false);

  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const loadFlights = async (params = {}) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (params.from) qs.set('from', params.from);
      if (params.to) qs.set('to', params.to);
      if (params.date) qs.set('date', params.date);
      const data = await api.get(`/flights/search?${qs.toString()}`);
      setFlights(data.flights || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    api.get('/airports').then((d) => setAirports(d.airports || [])).catch((e) => toast.error(e.message));
    loadFlights();
  }, []);

  const handleSearch = (e) => {
    e.preventDefault();
    loadFlights({ from, to, date });
  };

  const handleReset = () => {
    setFrom('');
    setTo('');
    setDate('');
    loadFlights({});
  };

  const handleBook = (flight) => {
    if (!user) {
      toast.info('Please log in as a customer to book a flight.');
      navigate('/login', { state: { redirectTo: `/customer/book/${flight.flight_id}`, flight } });
      return;
    }
    if (user.user_role !== 'customer') {
      toast.error('Only customer accounts can create bookings.');
      return;
    }
    navigate(`/customer/book/${flight.flight_id}`, { state: { flight } });
  };

  return (
    <div className="space-y-6">
      <section className="bg-gradient-to-br from-slate-900 via-slate-800 to-sky-900 text-white rounded-2xl p-6 sm:p-8 shadow-lg">
        <div className="max-w-3xl">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Find & Book Your Next Flight</h1>
          <p className="text-slate-300 mt-1.5 text-sm sm:text-base">
            Live seat availability, multi-class fares, and instant schedule updates powered by PostgreSQL.
          </p>
        </div>

        <form onSubmit={handleSearch} className="mt-6 grid grid-cols-1 sm:grid-cols-4 gap-3 bg-white/10 backdrop-blur p-4 rounded-xl border border-white/15">
          <div>
            <label className="block text-xs font-medium text-slate-200 mb-1">Origin</label>
            <select
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="w-full rounded-lg bg-white text-slate-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
            >
              <option value="">All Origins</option>
              {airports.map((a) => (
                <option key={a.airport_id} value={a.iata_code}>
                  {a.city} ({a.iata_code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-200 mb-1">Destination</label>
            <select
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="w-full rounded-lg bg-white text-slate-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
            >
              <option value="">All Destinations</option>
              {airports.map((a) => (
                <option key={a.airport_id} value={a.iata_code}>
                  {a.city} ({a.iata_code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-200 mb-1">Departure Date (optional)</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-lg bg-white text-slate-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
            />
          </div>

          <div className="flex items-end gap-2">
            <button
              type="submit"
              className="flex-1 inline-flex items-center justify-center gap-1.5 bg-sky-500 hover:bg-sky-400 text-white font-semibold px-4 py-2 rounded-lg text-sm transition cursor-pointer"
            >
              <Search className="w-4 h-4" />
              <span>Search</span>
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="px-3 py-2 rounded-lg bg-white/15 hover:bg-white/25 text-white text-sm transition cursor-pointer"
            >
              All
            </button>
          </div>
        </form>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-800">
            Available Flights ({flights.length})
          </h2>
          {loading && <span className="text-sm text-slate-500">Searching...</span>}
        </div>

        {flights.length === 0 && !loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-500">
            No open flights match your criteria. Try clearing the date or selecting another route.
          </div>
        ) : (
          <div className="grid gap-3">
            {flights.map((f) => (
              <div
                key={f.flight_id}
                className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-sky-300 transition shadow-xs"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="inline-flex items-center gap-1 font-mono font-bold text-slate-900 text-base">
                      <Plane className="w-4 h-4 text-sky-600" />
                      {f.flight_number}
                    </span>
                    <StatusBadge status={f.status} />
                    <span className="text-xs text-slate-500">{f.aircraft_model}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700 font-medium">
                    <span>{f.origin_city} ({f.origin_code})</span>
                    <ArrowRight className="w-4 h-4 text-slate-400" />
                    <span>{f.dest_city} ({f.dest_code})</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      Dep: {formatFlightTime(f.scheduled_departure, f.origin_timezone)}
                    </span>
                    <span>
                      Arr: {formatFlightTime(f.scheduled_arrival, f.dest_timezone)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" />
                      {f.seats_available} seats open
                      {Number(f.overbooking_percent) > 0 && ` (+${f.overbooking_percent}% overbook cap)`}
                    </span>
                  </div>
                </div>

                <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 border-t sm:border-t-0 pt-3 sm:pt-0 border-slate-100">
                  <div className="text-right">
                    <div className="text-xs text-slate-500">Base Fare from</div>
                    <div className="text-lg font-bold text-slate-900">{formatMoney(f.base_fare)}</div>
                  </div>
                  <button
                    onClick={() => handleBook(f)}
                    className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold transition cursor-pointer"
                  >
                    Book Flight
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
