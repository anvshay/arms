import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Armchair, CheckCircle } from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../components/ToastContext';
import SeatMap from '../../components/SeatMap';

export default function CheckIn() {
  const [searchParams] = useSearchParams();
  const toast = useToast();

  const [ticketId, setTicketId] = useState(searchParams.get('ticketId') || '');
  const [flightId, setFlightId] = useState(searchParams.get('flightId') || '');
  const [flights, setFlights] = useState([]);
  const [seatInfo, setSeatInfo] = useState(null);
  const [selectedSeat, setSelectedSeat] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [ticketInfo, setTicketInfo] = useState(null);

  const loadSeats = async (fId) => {
    if (!fId) return;
    try {
      const data = await api.get(`/flights/${fId}/seats`);
      setSeatInfo(data);
    } catch (err) {
      toast.error(err.message);
    }
  };

  useEffect(() => {
    api.get('/staff/flights').then((d) => setFlights(d.flights || [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (flightId) loadSeats(flightId);
  }, [flightId]);

  // Look the ticket up so the seat map opens on its flight and only offers seats in the cabin of its fare class
  useEffect(() => {
    const id = Number(ticketId);
    if (!Number.isInteger(id) || id <= 0) {
      setTicketInfo(null);
      return undefined;
    }
    const timer = setTimeout(async () => {
      try {
        const data = await api.get(`/staff/tickets/${id}/seat-context`);
        setTicketInfo(data.ticket);
        setFlightId(String(data.ticket.flight_id));
      } catch {
        setTicketInfo(null);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [ticketId]);

  const handleCheckIn = async (e) => {
    e.preventDefault();
    if (!ticketId || !selectedSeat) {
      toast.error('Please enter a Ticket ID and pick a seat');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post('/staff/checkin', {
        ticketId: Number(ticketId),
        seatNumber: selectedSeat,
      });
      toast.success(`Checked in Ticket #${res.ticket.ticket_id} to seat ${res.ticket.seat_number}`);
      if (flightId) loadSeats(flightId);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleBoard = async () => {
    if (!ticketId) return;
    try {
      await api.post('/staff/board', { ticketId: Number(ticketId) });
      toast.success(`Ticket #${ticketId} boarded!`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Passenger Check-In & Seat Map</h1>
        <p className="text-sm text-slate-500">
          Select an open seat from <code className="text-xs bg-slate-200 px-1 rounded">fn_available_seats</code> and check in via <code className="text-xs bg-slate-200 px-1 rounded">sp_check_in</code>
        </p>
      </div>

      <form onSubmit={handleCheckIn} className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Ticket ID *</label>
          <input
            type="number"
            required
            value={ticketId}
            onChange={(e) => setTicketId(e.target.value)}
            placeholder="e.g. 4"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Flight (for Seat Map)</label>
          <select
            value={flightId}
            onChange={(e) => setFlightId(e.target.value)}
            disabled={Boolean(ticketInfo)}
            title={ticketInfo ? 'The flight follows the ticket' : undefined}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
          >
            <option value="">Select a flight...</option>
            {flights.map((f) => (
              <option key={f.flight_id} value={f.flight_id}>
                {f.flight_number} ({f.origin_code}→{f.dest_code}) [{f.status}]
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Seat Number *</label>
          <input
            required
            value={selectedSeat}
            onChange={(e) => setSelectedSeat(e.target.value.toUpperCase())}
            placeholder="e.g. 4B"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase"
          />
        </div>

        <div className="flex gap-2">
          <button
            type="submit"
            disabled={submitting}
            className="flex-1 inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2 px-4 rounded-lg text-sm cursor-pointer"
          >
            <Armchair className="w-4 h-4" />
            Check In
          </button>
          <button
            type="button"
            onClick={handleBoard}
            className="inline-flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2 px-3 rounded-lg text-sm cursor-pointer"
            title="Board checked-in passenger"
          >
            <CheckCircle className="w-4 h-4" />
            Board
          </button>
        </div>
      </form>

      {ticketInfo && (
        <div className="bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-3 text-sm text-indigo-900">
          Ticket #{ticketInfo.ticket_id}: <strong>{ticketInfo.passenger_name}</strong> · flight {ticketInfo.flight_number} ·{' '}
          {ticketInfo.fare_class_name} → <strong>{ticketInfo.cabin}</strong> cabin
          {ticketInfo.seat_number && <> · currently in seat {ticketInfo.seat_number}</>}
        </div>
      )}

      {seatInfo && (
        <SeatMap
          aircraft={seatInfo.aircraft}
          takenSeats={seatInfo.takenSeats}
          selectedSeat={selectedSeat}
          onSelect={(s) => setSelectedSeat(s)}
          allowedCabin={ticketInfo?.cabin ?? null}
        />
      )}
    </div>
  );
}
