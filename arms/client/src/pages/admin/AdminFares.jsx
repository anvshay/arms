import { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../components/ToastContext';
import { formatMoney } from '../../utils/format';

const EMPTY_FC = { name: '', baggageAllowanceKg: 25, basePriceMultiplier: 1.5, isRefundable: true, changeFee: 1000 };

export default function AdminFares() {
  const [editingFcId, setEditingFcId] = useState(null);
  const [editingPolId, setEditingPolId] = useState(null);
  const [fareClasses, setFareClasses] = useState([]);
  const [policies, setPolicies] = useState([]);
  const [fcForm, setFcForm] = useState(EMPTY_FC);
  const [polForm, setPolForm] = useState({ fareClassId: '', minHoursBeforeDeparture: 48, refundPercentage: 80, flatFee: 500 });
  const toast = useToast();

  const load = async () => {
    try {
      const [fcRes, pRes] = await Promise.all([api.get('/admin/fare-classes'), api.get('/admin/refund-policies')]);
      setFareClasses(fcRes.fareClasses || []);
      setPolicies(pRes.policies || []);
      if (fcRes.fareClasses?.length > 0 && !polForm.fareClassId) {
        setPolForm((p) => ({ ...p, fareClassId: String(fcRes.fareClasses[0].fare_class_id) }));
      }
    } catch (err) {
      toast.error(err.message);
    }
  };

  useEffect(() => { load(); }, []);

  const addFareClass = async (e) => {
    e.preventDefault();
    try {
      if (editingFcId) {
        await api.put(`/admin/fare-classes/${editingFcId}`, fcForm);
        toast.success('Fare class updated');
      } else {
        await api.post('/admin/fare-classes', fcForm);
        toast.success('Fare class added');
      }
      setEditingFcId(null);
      setFcForm(EMPTY_FC);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const startEditFc = (fc) => {
    setEditingFcId(fc.fare_class_id);
    setFcForm({
      name: fc.name,
      baggageAllowanceKg: Number(fc.baggage_allowance_kg),
      basePriceMultiplier: Number(fc.base_price_multiplier),
      isRefundable: fc.is_refundable,
      changeFee: Number(fc.change_fee),
    });
  };

  const startEditPol = (p) => {
    setEditingPolId(p.policy_id);
    setPolForm({
      fareClassId: String(p.fare_class_id),
      minHoursBeforeDeparture: Number(p.min_hours_before_departure),
      refundPercentage: Number(p.refund_percentage),
      flatFee: Number(p.flat_fee),
    });
  };

  const deleteFareClass = async (id) => {
    try {
      await api.del(`/admin/fare-classes/${id}`);
      toast.success('Fare class deleted');
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const addPolicy = async (e) => {
    e.preventDefault();
    try {
      if (editingPolId) {
        await api.put(`/admin/refund-policies/${editingPolId}`, polForm);
        toast.success('Refund policy tier updated');
        setEditingPolId(null);
      } else {
        await api.post('/admin/refund-policies', polForm);
        toast.success('Refund policy tier added');
      }
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const deletePolicy = async (id) => {
    try {
      await api.del(`/admin/refund-policies/${id}`);
      toast.success('Refund policy deleted');
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Fare Classes & Refund Policy Tiers</h1>
        <p className="text-sm text-slate-500">Manage fare multipliers, baggage allowances, and time-tiered cancellation rules</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={addFareClass} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">{editingFcId ? 'Edit Fare Class' : 'Add Fare Class'}</h2>
            {editingFcId && (
              <button type="button" onClick={() => { setEditingFcId(null); setFcForm(EMPTY_FC); }} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 cursor-pointer">
                <X className="w-3.5 h-3.5" /> Cancel edit
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Name (e.g. Premium Economy)" value={fcForm.name} onChange={(e) => setFcForm({ ...fcForm, name: e.target.value })} className="col-span-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
            <div>
              <label className="block text-[11px] text-slate-500">Baggage Allowance (kg)</label>
              <input type="number" step="0.5" min="0" required value={fcForm.baggageAllowanceKg} onChange={(e) => setFcForm({ ...fcForm, baggageAllowanceKg: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500">Price Multiplier</label>
              <input type="number" step="0.05" min="0.1" required value={fcForm.basePriceMultiplier} onChange={(e) => setFcForm({ ...fcForm, basePriceMultiplier: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500">Change Fee</label>
              <input type="number" min="0" required value={fcForm.changeFee} onChange={(e) => setFcForm({ ...fcForm, changeFee: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
            </div>
            <label className="flex items-center gap-2 text-xs font-medium self-end pb-2 cursor-pointer">
              <input type="checkbox" checked={fcForm.isRefundable} onChange={(e) => setFcForm({ ...fcForm, isRefundable: e.target.checked })} />
              Refundable
            </label>
          </div>
          <button type="submit" className="inline-flex items-center gap-1 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold px-4 py-2 rounded-lg cursor-pointer">
            {editingFcId ? <Pencil className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            {editingFcId ? 'Save Fare Class' : 'Add Fare Class'}
          </button>
        </form>

        <form onSubmit={addPolicy} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">{editingPolId ? 'Edit Refund Policy Tier' : 'Add Refund Policy Tier'}</h2>
            {editingPolId && (
              <button type="button" onClick={() => setEditingPolId(null)} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 cursor-pointer">
                <X className="w-3.5 h-3.5" /> Cancel edit
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="block text-[11px] text-slate-500">Fare Class</label>
              <select value={polForm.fareClassId} onChange={(e) => setPolForm({ ...polForm, fareClassId: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
                {fareClasses.map((fc) => <option key={fc.fare_class_id} value={fc.fare_class_id}>{fc.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500">Min Hours Before Dep.</label>
              <input type="number" min="0" required value={polForm.minHoursBeforeDeparture} onChange={(e) => setPolForm({ ...polForm, minHoursBeforeDeparture: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500">Refund %</label>
              <input type="number" min="0" max="100" step="0.5" required value={polForm.refundPercentage} onChange={(e) => setPolForm({ ...polForm, refundPercentage: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500">Flat Fee</label>
              <input type="number" min="0" step="0.01" required value={polForm.flatFee} onChange={(e) => setPolForm({ ...polForm, flatFee: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
            </div>
          </div>
          <button type="submit" className="inline-flex items-center gap-1 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-4 py-2 rounded-lg cursor-pointer">
            {editingPolId ? <Pencil className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            {editingPolId ? 'Save Policy Tier' : 'Add Policy Tier'}
          </button>
        </form>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <div className="px-4 py-3 border-b border-slate-100 font-semibold text-sm">Fare Classes</div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="text-left px-4 py-2.5">Name</th>
              <th className="text-right px-4 py-2.5">Allowance</th>
              <th className="text-right px-4 py-2.5">Multiplier</th>
              <th className="text-center px-4 py-2.5">Refundable</th>
              <th className="text-right px-4 py-2.5">Change Fee</th>
              <th className="text-right px-4 py-2.5">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {fareClasses.map((fc) => (
              <tr key={fc.fare_class_id}>
                <td className="px-4 py-2.5 font-semibold">{fc.name}</td>
                <td className="px-4 py-2.5 text-right">{fc.baggage_allowance_kg} kg</td>
                <td className="px-4 py-2.5 text-right font-mono">{fc.base_price_multiplier}×</td>
                <td className="px-4 py-2.5 text-center">{fc.is_refundable ? 'Yes' : 'No'}</td>
                <td className="px-4 py-2.5 text-right font-mono">{formatMoney(fc.change_fee)}</td>
                <td className="px-4 py-2.5 text-right whitespace-nowrap">
                  <button onClick={() => startEditFc(fc)} className="p-1 text-slate-700 hover:bg-slate-100 rounded cursor-pointer" title="Edit"><Pencil className="w-4 h-4" /></button>
                  <button onClick={() => deleteFareClass(fc.fare_class_id)} className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <div className="px-4 py-3 border-b border-slate-100 font-semibold text-sm">Refund Policy Tiers</div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="text-left px-4 py-2.5">Fare Class</th>
              <th className="text-right px-4 py-2.5">Min Hours Before Dep.</th>
              <th className="text-right px-4 py-2.5">Refund %</th>
              <th className="text-right px-4 py-2.5">Flat Fee</th>
              <th className="text-right px-4 py-2.5">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {policies.map((p) => (
              <tr key={p.policy_id}>
                <td className="px-4 py-2.5 font-medium">{p.fare_class_name}</td>
                <td className="px-4 py-2.5 text-right font-mono">&ge; {p.min_hours_before_departure}h</td>
                <td className="px-4 py-2.5 text-right font-semibold">{p.refund_percentage}%</td>
                <td className="px-4 py-2.5 text-right font-mono">{formatMoney(p.flat_fee)}</td>
                <td className="px-4 py-2.5 text-right whitespace-nowrap">
                  <button onClick={() => startEditPol(p)} className="p-1 text-slate-700 hover:bg-slate-100 rounded cursor-pointer" title="Edit"><Pencil className="w-4 h-4" /></button>
                  <button onClick={() => deletePolicy(p.policy_id)} className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
