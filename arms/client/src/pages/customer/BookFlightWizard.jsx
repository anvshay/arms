import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, CreditCard, Plus, Trash2, UserPlus } from 'lucide-react';
import { api } from '../../api';
import { useAuth } from '../../AuthContext';
import { useToast } from '../../components/ToastContext';
import { formatFlightTime, formatMoney } from '../../utils/format';

export default function BookFlightWizard() {
  const { flightId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();

  const [step, setStep] = useState(1);
  const [flight, setFlight] = useState(location.state?.flight || null);
  const [savedPassengers, setSavedPassengers] = useState([]);
  const [fareClasses, setFareClasses] = useState([]);
  const [selections, setSelections] = useState([]); // [{ passengerId, fareClassId }]

  const [showNewPax, setShowNewPax] = useState(false);
  const [newPax, setNewPax] = useState({
    firstName: '',
    lastName: '',
    dateOfBirth: '',
    gender: 'male',
    nationality: 'Pakistani',
    passportNumber: '',
    passportExpiry: '',
    email: '',
    phone: '',
  });

  const [contactEmail, setContactEmail] = useState(user?.email || '');
  const [contactPhone, setContactPhone] = useState(user?.phone || '');
  const [payMode, setPayMode] = useState('full'); // 'full' | 'partial' | 'later'
  const [customAmount, setCustomAmount] = useState('');
  const [method, setMethod] = useState('credit_card');
  const [simulateFail, setSimulateFail] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadData = async () => {
    try {
      const [paxRes, fcRes] = await Promise.all([api.get('/passengers'), api.get('/fare-classes')]);
      setSavedPassengers(paxRes.passengers || []);
      const fcs = fcRes.fareClasses || [];
      setFareClasses(fcs);

      if (!flight) {
        const fRes = await api.get('/flights/search');
        const found = (fRes.flights || []).find((f) => String(f.flight_id) === String(flightId));
        if (found) setFlight(found);
      }

      if (paxRes.passengers?.length > 0 && fcs.length > 0 && selections.length === 0) {
        setSelections([{ passengerId: paxRes.passengers[0].passenger_id, fareClassId: fcs[0].fare_class_id }]);
      }
    } catch (err) {
      toast.error(err.message);
    }
  };

  useEffect(() => {
    loadData();
  }, [flightId]);

  useEffect(() => {
    if (user) {
      if (!contactEmail) setContactEmail(user.email || '');
      if (!contactPhone) setContactPhone(user.phone || '');
    }
  }, [user]);

  const addSelectionRow = () => {
    if (!savedPassengers.length || !fareClasses.length) {
      toast.info('Add a passenger first.');
      setShowNewPax(true);
      return;
    }
    const usedIds = new Set(selections.map((s) => Number(s.passengerId)));
    const nextPax = savedPassengers.find((p) => !usedIds.has(p.passenger_id)) || savedPassengers[0];
    setSelections((prev) => [...prev, { passengerId: nextPax.passenger_id, fareClassId: fareClasses[0].fare_class_id }]);
  };

  const updateSelection = (idx, field, val) => {
    setSelections((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: Number(val) } : row)));
  };

  const removeSelection = (idx) => {
    setSelections((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleCreatePassenger = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/passengers', newPax);
      toast.success(`Passenger ${res.passenger.first_name} saved`);
      setSavedPassengers((prev) => [res.passenger, ...prev]);
      if (fareClasses.length > 0) {
        setSelections((prev) => [...prev, { passengerId: res.passenger.passenger_id, fareClassId: fareClasses[0].fare_class_id }]);
      }
      setShowNewPax(false);
      setNewPax({
        firstName: '', lastName: '', dateOfBirth: '', gender: 'male',
        nationality: 'Pakistani', passportNumber: '', passportExpiry: '', email: '', phone: '',
      });
    } catch (err) {
      toast.error(err.message);
    }
  };

  // Calculate integer-cents exact total from base_fare * multiplier
  const lineItems = selections.map((sel) => {
    const pax = savedPassengers.find((p) => p.passenger_id === Number(sel.passengerId));
    const fc = fareClasses.find((f) => f.fare_class_id === Number(sel.fareClassId));
    const baseCents = Math.round(Number(flight?.base_fare || 0) * 100);
    const multBp = Math.round(Number(fc?.base_price_multiplier || 1) * 100);
    const fareCents = Math.round((baseCents * multBp) / 100);
    return { sel, pax, fc, fareCents, fareStr: (fareCents / 100).toFixed(2) };
  });
  const totalCents = lineItems.reduce((acc, it) => acc + it.fareCents, 0);
  const totalStr = (totalCents / 100).toFixed(2);

  const handleConfirmBooking = async () => {
    setSubmitting(true);
    try {
      const amount =
        payMode === 'later'
          ? 0
          : payMode === 'full'
            ? Number(totalStr)
            : Number(customAmount || 0);

      const res = await api.post('/bookings', {
        flightId: Number(flightId),
        passengers: selections,
        contact: { email: contactEmail, phone: contactPhone },
        payment: amount > 0 ? { amount, method, simulateFail, currency: 'PKR' } : null,
      });

      if (simulateFail && amount > 0) {
        toast.info(`Booking ${res.booking.booking_reference} created with simulated FAILED payment!`);
      } else {
        toast.success(`Booking ${res.booking.booking_reference} confirmed (${res.booking.status.replace('_', ' ')})`);
      }
      navigate(`/customer/bookings/${res.booking.booking_id}`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (!flight) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <p className="text-slate-600 mb-4">Flight details not found or flight is no longer open for booking.</p>
        <button onClick={() => navigate('/')} className="px-4 py-2 bg-sky-600 text-white rounded-lg text-sm">
          Back to Flight Search
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <button
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Search
        </button>
        <div className="flex items-center gap-2 text-xs font-semibold">
          <span className={`px-2.5 py-1 rounded-full ${step === 1 ? 'bg-sky-600 text-white' : 'bg-emerald-100 text-emerald-800'}`}>
            1. Passengers & Fare Class
          </span>
          <span className="text-slate-400">→</span>
          <span className={`px-2.5 py-1 rounded-full ${step === 2 ? 'bg-sky-600 text-white' : 'bg-slate-200 text-slate-600'}`}>
            2. Review & Pay
          </span>
        </div>
      </div>

      {/* Flight Summary Banner */}
      <div className="bg-slate-900 text-white rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs text-sky-400 font-semibold uppercase tracking-wider">Selected Flight</div>
          <div className="text-lg font-bold mt-0.5">
            {flight.flight_number} · {flight.origin_code} → {flight.dest_code}
          </div>
          <div className="text-xs text-slate-300 mt-1">
            Departs {formatFlightTime(flight.scheduled_departure, flight.origin_timezone)} · {flight.aircraft_model}
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs text-slate-400">Base Fare</div>
          <div className="text-xl font-bold">{formatMoney(flight.base_fare)}</div>
          <div className="text-xs text-sky-300">{flight.seats_available} seats available</div>
        </div>
      </div>

      {step === 1 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Step 1: Select Passengers & Fare Class</h2>
              <p className="text-xs text-slate-500">
                Rules enforced on confirmation: passport validity (BR11), duplicate passenger prevention (BR9), overbooking cap.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowNewPax((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-medium cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                New Passenger
              </button>
              <button
                type="button"
                onClick={addSelectionRow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Ticket
              </button>
            </div>
          </div>

          {showNewPax && (
            <form onSubmit={handleCreatePassenger} className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-semibold text-slate-800">Add New Passenger</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input required placeholder="First Name *" value={newPax.firstName} onChange={(e) => setNewPax({ ...newPax, firstName: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white" />
                <input required placeholder="Last Name *" value={newPax.lastName} onChange={(e) => setNewPax({ ...newPax, lastName: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white" />
                <input required placeholder="Nationality *" value={newPax.nationality} onChange={(e) => setNewPax({ ...newPax, nationality: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white" />
                <div>
                  <label className="text-[11px] text-slate-500">Date of Birth *</label>
                  <input type="date" required value={newPax.dateOfBirth} onChange={(e) => setNewPax({ ...newPax, dateOfBirth: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white" />
                </div>
                <input required placeholder="Passport Number *" value={newPax.passportNumber} onChange={(e) => setNewPax({ ...newPax, passportNumber: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white self-end" />
                <div>
                  <label className="text-[11px] text-slate-500">Passport Expiry *</label>
                  <input type="date" required value={newPax.passportExpiry} onChange={(e) => setNewPax({ ...newPax, passportExpiry: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowNewPax(false)} className="px-3 py-1.5 text-xs text-slate-600">Cancel</button>
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium cursor-pointer">Save Passenger</button>
              </div>
            </form>
          )}

          {selections.length === 0 ? (
            <div className="border border-dashed border-slate-300 rounded-xl p-6 text-center text-sm text-slate-500">
              No passengers added yet. Click <strong>Add Ticket</strong> or <strong>New Passenger</strong>.
            </div>
          ) : (
            <div className="space-y-3">
              {selections.map((sel, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <div className="sm:col-span-6">
                    <label className="block text-xs font-medium text-slate-500 mb-1">Passenger #{idx + 1}</label>
                    <select
                      value={sel.passengerId}
                      onChange={(e) => updateSelection(idx, 'passengerId', e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {savedPassengers.map((p) => (
                        <option key={p.passenger_id} value={p.passenger_id}>
                          {p.first_name} {p.last_name} ({p.passport_number}, exp {String(p.passport_expiry).slice(0, 10)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-5">
                    <label className="block text-xs font-medium text-slate-500 mb-1">Fare Class</label>
                    <select
                      value={sel.fareClassId}
                      onChange={(e) => updateSelection(idx, 'fareClassId', e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {fareClasses.map((fc) => {
                        const price = ((Number(flight.base_fare) * Number(fc.base_price_multiplier))).toFixed(2);
                        return (
                          <option key={fc.fare_class_id} value={fc.fare_class_id}>
                            {fc.name} ({fc.is_refundable ? 'Refundable' : 'Non-refundable'}, {fc.baggage_allowance_kg}kg) — {formatMoney(price)}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                  <div className="sm:col-span-1 flex justify-end pt-4 sm:pt-0">
                    <button
                      type="button"
                      onClick={() => removeSelection(idx)}
                      className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                      title="Remove passenger"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between pt-4 border-t border-slate-100">
            <div>
              <span className="text-xs text-slate-500">Estimated Total</span>
              <div className="text-xl font-bold text-slate-900">{formatMoney(totalStr)}</div>
            </div>
            <button
              type="button"
              disabled={selections.length === 0}
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
            >
              <span>Review & Pay</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900">Step 2: Review & Payment</h2>
            <button onClick={() => setStep(1)} className="text-xs text-sky-600 hover:underline cursor-pointer">
              ← Edit Passengers
            </button>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="text-left px-4 py-2.5">Passenger</th>
                  <th className="text-left px-4 py-2.5">Fare Class</th>
                  <th className="text-right px-4 py-2.5">Fare</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lineItems.map((it, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-2.5 font-medium">
                      {it.pax?.first_name} {it.pax?.last_name} <span className="text-xs text-slate-400">({it.pax?.passport_number})</span>
                    </td>
                    <td className="px-4 py-2.5">
                      {it.fc?.name} <span className="text-xs text-slate-500">({it.fc?.base_price_multiplier}×)</span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold">{formatMoney(it.fareStr)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 font-bold">
                <tr>
                  <td colSpan={2} className="px-4 py-3 text-right">Total Booking Amount</td>
                  <td className="px-4 py-3 text-right text-base text-slate-900">{formatMoney(totalStr)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Contact Email *</label>
              <input
                type="email"
                required
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Contact Phone</label>
              <input
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-4">
            <div className="flex items-center gap-2 font-semibold text-slate-800 text-sm">
              <CreditCard className="w-4 h-4 text-sky-600" />
              <span>Payment Option</span>
            </div>

            <div className="flex flex-wrap gap-3">
              {[
                { id: 'full', label: `Pay Full (${formatMoney(totalStr)})` },
                { id: 'partial', label: 'Pay Instalment' },
                { id: 'later', label: 'Pay Later (Pending)' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPayMode(opt.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                    payMode === opt.id
                      ? 'bg-sky-600 border-sky-600 text-white'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {payMode !== 'later' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {payMode === 'partial' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Instalment Amount (PKR)</label>
                    <input
                      type="number"
                      min="1"
                      step="0.01"
                      value={customAmount}
                      onChange={(e) => setCustomAmount(e.target.value)}
                      placeholder={`Up to ${totalStr}`}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Payment Method</label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="credit_card">Credit Card</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="wire">Wire</option>
                    <option value="cash">Cash</option>
                  </select>
                </div>
              </div>
            )}

            {payMode !== 'later' && (
              <label className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={simulateFail}
                  onChange={(e) => setSimulateFail(e.target.checked)}
                />
                <span>
                  <strong>Simulate failed payment</strong> (sends <code className="bg-amber-100 px-1 rounded">p_status='failed'</code> to demo Trigger T7 auto-cancelling failed payments on repayment)
                </span>
              </label>
            )}
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              disabled={submitting}
              onClick={handleConfirmBooking}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{submitting ? 'Processing...' : 'Confirm Booking'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
