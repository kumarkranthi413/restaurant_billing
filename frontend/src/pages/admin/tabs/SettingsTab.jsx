import React, { useState, useEffect } from 'react';
import { Save, History } from 'lucide-react';
import api, { getErrorMessage } from '../../../shared/api';
import { useAuth } from '../../../shared/AuthContext';
import { useToast } from '../../../shared/ToastContext';
import { formatDateTime } from '../../../shared/format';

export default function SettingsTab() {
  const { setSettings } = useAuth();
  const { showToast } = useToast();
  const [form, setForm] = useState(null);
  const [logs, setLogs] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([api.get('/admin/settings'), api.get('/admin/audit-logs')])
      .then(([sRes, lRes]) => {
        setForm(sRes.data.settings);
        setLogs(lRes.data.logs);
      })
      .catch((err) => showToast(getErrorMessage(err), 'error'));
  }, [showToast]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await api.patch('/admin/settings', form);
      setForm(data.settings);
      setSettings(data.settings);
      showToast('Restaurant settings saved.');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!form) return <div className="card p-8 text-center text-xs text-stone-500">Loading settings...</div>;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      <form onSubmit={handleSave} className="lg:col-span-6 card p-5 space-y-3 text-xs">
        <div>
          <h2 className="text-base font-bold text-stone-900">Restaurant &amp; Tax Settings</h2>
          <p className="text-xs text-stone-500">Used on receipts, GST invoices, and POS billing totals</p>
        </div>

        <div className="grid grid-cols-2 gap-3 pt-1">
          <div className="col-span-2">
            <label className="mb-1 block font-semibold text-stone-600">Restaurant Name</label>
            <input className="input-field" value={form.restaurant_name || ''} onChange={(e) => setForm({ ...form, restaurant_name: e.target.value })} />
          </div>
          <div className="col-span-2">
            <label className="mb-1 block font-semibold text-stone-600">Address</label>
            <input className="input-field" value={form.address || ''} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-stone-600">Phone</label>
            <input className="input-field" value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-stone-600">GSTIN</label>
            <input className="input-field" value={form.gstin || ''} onChange={(e) => setForm({ ...form, gstin: e.target.value })} />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-stone-600">CGST (%)</label>
            <input type="number" step="0.01" className="input-field" value={form.cgst_percent} onChange={(e) => setForm({ ...form, cgst_percent: Number(e.target.value) })} />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-stone-600">SGST (%)</label>
            <input type="number" step="0.01" className="input-field" value={form.sgst_percent} onChange={(e) => setForm({ ...form, sgst_percent: Number(e.target.value) })} />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-stone-600">Service Charge (%)</label>
            <input type="number" step="0.01" className="input-field" value={form.service_charge_percent} onChange={(e) => setForm({ ...form, service_charge_percent: Number(e.target.value) })} />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-stone-600">Currency Symbol</label>
            <input className="input-field" value={form.currency_symbol || '₹'} onChange={(e) => setForm({ ...form, currency_symbol: e.target.value })} />
          </div>
          <div className="col-span-2">
            <label className="mb-1 block font-semibold text-stone-600">Receipt Footer Message</label>
            <input className="input-field" value={form.receipt_footer || ''} onChange={(e) => setForm({ ...form, receipt_footer: e.target.value })} />
          </div>
        </div>

        <button type="submit" disabled={saving} className="btn-primary w-full mt-2">
          <Save className="h-4 w-4" /> {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </form>

      <div className="lg:col-span-6 card overflow-hidden">
        <div className="border-b border-surface-border px-5 py-3.5 flex items-center gap-2">
          <History className="h-4 w-4 text-stone-500" />
          <h3 className="text-sm font-bold text-stone-900">Recent Audit Log</h3>
        </div>
        <div className="max-h-[460px] overflow-y-auto divide-y divide-stone-100">
          {logs.map((log) => (
            <div key={log.id} className="px-5 py-2.5 text-xs flex items-start justify-between gap-2">
              <div>
                <span className="font-bold text-stone-900">{log.action}</span>
                <span className="ml-1.5 text-stone-500">({log.entity_type} #{log.entity_id || '—'})</span>
                <div className="text-[11px] text-stone-500">
                  {log.user_name || 'System'} · {log.user_role || '—'}
                </div>
              </div>
              <div className="text-[10px] text-stone-400 shrink-0">{formatDateTime(log.created_at)}</div>
            </div>
          ))}
          {!logs.length && <div className="p-8 text-center text-xs text-stone-400">No audit entries yet.</div>}
        </div>
      </div>
    </div>
  );
}
