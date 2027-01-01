import React, { useState, useEffect, useCallback } from 'react';
import {
  Wrench,
  Plus,
  CalendarClock,
  CheckCircle2,
  Server,
  AlertCircle,
} from 'lucide-react';
import api, { getErrorMessage } from '../../../shared/api';
import { useAuth } from '../../../shared/AuthContext';
import { useToast } from '../../../shared/ToastContext';
import Modal from '../../../shared/Modal';
import { formatCurrency, formatDate, titleCase } from '../../../shared/format';
import { PRIORITY_BADGE, TICKET_STATUS_BADGE, ASSET_STATUS_BADGE } from '../../../shared/constants';

export default function MaintenanceTab() {
  const { currency } = useAuth();
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState('tickets'); // 'tickets' | 'assets' | 'schedules'
  const [data, setData] = useState({ assets: [], tickets: [], schedules: [], assignees: [], categories: [] });

  // Modals
  const [ticketModal, setTicketModal] = useState(false);
  const [editTicket, setEditTicket] = useState(null);
  const [assetModal, setAssetModal] = useState(false);
  const [schedModal, setSchedModal] = useState(false);

  const [ticketForm, setTicketForm] = useState({
    title: '', description: '', asset_id: '', priority: 'medium', ticket_type: 'corrective', location: '', assigned_to: '', estimated_cost: 0, due_date: '',
  });
  const [updateForm, setUpdateForm] = useState({
    status: 'open', priority: 'medium', assigned_to: '', vendor_name: '', actual_cost: 0, resolution_notes: '',
  });
  const [assetForm, setAssetForm] = useState({
    asset_code: '', name: '', category: 'Cooking', location: '', manufacturer: '', model_number: '', warranty_expiry: '', next_service_date: '',
  });
  const [schedForm, setSchedForm] = useState({
    asset_id: '', title: '', checklist: '', frequency_days: 30, next_due_date: '', assigned_to: '',
  });

  const load = useCallback(async () => {
    try {
      const res = await api.get('/admin/maintenance/overview');
      setData(res.data);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const createTicket = async (e) => {
    e.preventDefault();
    try {
      await api.post('/admin/maintenance/tickets', {
        ...ticketForm,
        asset_id: ticketForm.asset_id || null,
        assigned_to: ticketForm.assigned_to || null,
        due_date: ticketForm.due_date || null,
      });
      setTicketModal(false);
      setTicketForm({ title: '', description: '', asset_id: '', priority: 'medium', ticket_type: 'corrective', location: '', assigned_to: '', estimated_cost: 0, due_date: '' });
      showToast('Maintenance ticket created.');
      load();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const openUpdateTicket = (t) => {
    setEditTicket(t);
    setUpdateForm({
      status: t.status,
      priority: t.priority,
      assigned_to: t.assigned_to || '',
      vendor_name: t.vendor_name || '',
      actual_cost: t.actual_cost || 0,
      resolution_notes: t.resolution_notes || '',
    });
  };

  const saveTicketUpdate = async (e) => {
    e.preventDefault();
    if (!editTicket) return;
    try {
      await api.patch(`/admin/maintenance/tickets/${editTicket.id}`, {
        ...updateForm,
        assigned_to: updateForm.assigned_to || null,
      });
      setEditTicket(null);
      showToast('Ticket updated.');
      load();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const createAsset = async (e) => {
    e.preventDefault();
    try {
      await api.post('/admin/maintenance/assets', assetForm);
      setAssetModal(false);
      setAssetForm({ asset_code: '', name: '', category: 'Cooking', location: '', manufacturer: '', model_number: '', warranty_expiry: '', next_service_date: '' });
      showToast('Equipment asset registered.');
      load();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const createSchedule = async (e) => {
    e.preventDefault();
    try {
      await api.post('/admin/maintenance/schedules', {
        ...schedForm,
        assigned_to: schedForm.assigned_to || null,
      });
      setSchedModal(false);
      setSchedForm({ asset_id: '', title: '', checklist: '', frequency_days: 30, next_due_date: '', assigned_to: '' });
      showToast('Preventive schedule added.');
      load();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const completeSchedule = async (sched) => {
    try {
      await api.post(`/admin/maintenance/schedules/${sched.id}/complete`);
      showToast(`Completed "${sched.title}". Next due date advanced.`);
      load();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const openCount = data.tickets.filter((t) => ['open', 'in_progress', 'on_hold'].includes(t.status)).length;
  const overdueCount = data.schedules.filter((s) => s.is_overdue).length;
  const attentionAssets = data.assets.filter((a) => a.status !== 'operational').length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-stone-900">Equipment &amp; Maintenance Tracker</h2>
          <p className="text-xs text-stone-500">Breakdown tickets, kitchen asset health, and preventive service schedules</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setTicketModal(true)} className="btn-primary text-xs py-2">
            <Plus className="h-3.5 w-3.5" /> New Ticket
          </button>
          <button onClick={() => setAssetModal(true)} className="btn-secondary text-xs py-2">
            <Server className="h-3.5 w-3.5" /> Add Asset
          </button>
          <button onClick={() => setSchedModal(true)} className="btn-secondary text-xs py-2">
            <CalendarClock className="h-3.5 w-3.5" /> Add PM
          </button>
        </div>
      </div>

      {/* Mini Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="card px-4 py-3 flex items-center justify-between">
          <div>
            <div className="text-xs text-stone-500 font-semibold">Active Tickets</div>
            <div className="text-2xl font-bold text-stone-900">{openCount}</div>
          </div>
          <Wrench className="h-5 w-5 text-rose-500" />
        </div>
        <div className="card px-4 py-3 flex items-center justify-between">
          <div>
            <div className="text-xs text-stone-500 font-semibold">Assets Needing Attention</div>
            <div className="text-2xl font-bold text-amber-700">{attentionAssets}</div>
          </div>
          <AlertCircle className="h-5 w-5 text-amber-500" />
        </div>
        <div className="card px-4 py-3 flex items-center justify-between">
          <div>
            <div className="text-xs text-stone-500 font-semibold">Overdue PM Tasks</div>
            <div className="text-2xl font-bold text-rose-700">{overdueCount}</div>
          </div>
          <CalendarClock className="h-5 w-5 text-sky-600" />
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex gap-1.5 rounded-xl bg-surface-muted p-1 w-fit">
        {[
          ['tickets', `Tickets (${data.tickets.length})`],
          ['assets', `Equipment (${data.assets.length})`],
          ['schedules', `PM Schedules (${data.schedules.length})`],
        ].map(([id, label]) => (
          <button
            key={id}
            onClick={() => setSubTab(id)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              subTab === id ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TICKETS */}
      {subTab === 'tickets' && (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-muted/60 text-stone-500 uppercase tracking-wide">
                <tr>
                  <th className="px-4 py-2.5">Ticket</th>
                  <th className="px-4 py-2.5">Asset / Location</th>
                  <th className="px-4 py-2.5">Priority</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Assigned To</th>
                  <th className="px-4 py-2.5 text-right">Cost</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {data.tickets.map((t) => (
                  <tr key={t.id} className="hover:bg-stone-50/70">
                    <td className="px-4 py-3">
                      <div className="font-bold text-stone-900">{t.ticket_number} — {t.title}</div>
                      <div className="text-[11px] text-stone-500 line-clamp-1">{t.description}</div>
                    </td>
                    <td className="px-4 py-3 text-stone-600">
                      {t.asset_name ? `${t.asset_code} · ${t.asset_name}` : t.table_code ? `Table ${t.table_code}` : t.location || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`badge ${PRIORITY_BADGE[t.priority] || ''}`}>{titleCase(t.priority)}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`badge ${TICKET_STATUS_BADGE[t.status] || ''}`}>{titleCase(t.status)}</span>
                    </td>
                    <td className="px-4 py-3 text-stone-600">{t.assigned_to_name || 'Unassigned'}</td>
                    <td className="px-4 py-3 text-right font-semibold">
                      {formatCurrency(Number(t.actual_cost) > 0 ? t.actual_cost : t.estimated_cost, currency)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button onClick={() => openUpdateTicket(t)} className="btn-secondary py-1.5 px-2.5 text-xs">
                        Manage
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ASSETS */}
      {subTab === 'assets' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {data.assets.map((a) => (
            <div key={a.id} className="card p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-stone-400">{a.asset_code} · {a.category}</div>
                  <div className="text-sm font-bold text-stone-900">{a.name}</div>
                </div>
                <span className={`badge ${ASSET_STATUS_BADGE[a.status] || ''}`}>{titleCase(a.status)}</span>
              </div>
              <div className="text-xs text-stone-600 space-y-1">
                <div>Location: <strong>{a.location}</strong></div>
                <div>Model: {a.manufacturer || '—'} {a.model_number || ''}</div>
                <div className="flex justify-between pt-1 border-t border-stone-100">
                  <span>Last service: {formatDate(a.last_service_date)}</span>
                  <span>Next due: <strong>{formatDate(a.next_service_date)}</strong></span>
                </div>
              </div>
              {a.open_ticket_count > 0 && (
                <div className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-700">
                  <Wrench className="h-3 w-3" /> {a.open_ticket_count} open ticket(s)
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* PREVENTIVE SCHEDULES */}
      {subTab === 'schedules' && (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-muted/60 text-stone-500 uppercase tracking-wide">
                <tr>
                  <th className="px-4 py-2.5">Schedule Task</th>
                  <th className="px-4 py-2.5">Asset</th>
                  <th className="px-4 py-2.5">Frequency</th>
                  <th className="px-4 py-2.5">Last Done</th>
                  <th className="px-4 py-2.5">Next Due</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {data.schedules.map((s) => (
                  <tr key={s.id} className={s.is_overdue ? 'bg-rose-50/40' : ''}>
                    <td className="px-4 py-3">
                      <div className="font-bold text-stone-900">{s.title}</div>
                      <div className="text-[11px] text-stone-500">{s.checklist || 'Standard inspection checklist'}</div>
                    </td>
                    <td className="px-4 py-3">{s.asset_code} · {s.asset_name}</td>
                    <td className="px-4 py-3">Every {s.frequency_days}d</td>
                    <td className="px-4 py-3 text-stone-500">{formatDate(s.last_done_date)}</td>
                    <td className="px-4 py-3">
                      <span className={`badge ${s.is_overdue ? 'bg-rose-100 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>
                        {formatDate(s.next_due_date)} {s.is_overdue ? '(Overdue)' : ''}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button onClick={() => completeSchedule(s)} className="btn-secondary py-1.5 px-2.5 text-xs">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Mark Done
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CREATE TICKET MODAL */}
      <Modal open={ticketModal} onClose={() => setTicketModal(false)} title="Log Maintenance Ticket">
        <form onSubmit={createTicket} className="space-y-3 text-xs">
          <input required className="input-field" placeholder="Ticket title *" value={ticketForm.title} onChange={(e) => setTicketForm({ ...ticketForm, title: e.target.value })} />
          <textarea required rows={3} className="input-field" placeholder="Describe the fault or service needed *" value={ticketForm.description} onChange={(e) => setTicketForm({ ...ticketForm, description: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <select className="input-field" value={ticketForm.asset_id} onChange={(e) => setTicketForm({ ...ticketForm, asset_id: e.target.value })}>
              <option value="">No specific asset</option>
              {data.assets.map((a) => <option key={a.id} value={a.id}>{a.asset_code} — {a.name}</option>)}
            </select>
            <select className="input-field" value={ticketForm.priority} onChange={(e) => setTicketForm({ ...ticketForm, priority: e.target.value })}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
            <input className="input-field" placeholder="Location" value={ticketForm.location} onChange={(e) => setTicketForm({ ...ticketForm, location: e.target.value })} />
            <select className="input-field" value={ticketForm.assigned_to} onChange={(e) => setTicketForm({ ...ticketForm, assigned_to: e.target.value })}>
              <option value="">Unassigned</option>
              {data.assignees.map((u) => <option key={u.id} value={u.id}>{u.full_name} ({u.role})</option>)}
            </select>
            <input type="number" min="0" className="input-field" placeholder="Estimated cost" value={ticketForm.estimated_cost} onChange={(e) => setTicketForm({ ...ticketForm, estimated_cost: e.target.value })} />
            <input type="date" className="input-field" value={ticketForm.due_date} onChange={(e) => setTicketForm({ ...ticketForm, due_date: e.target.value })} />
          </div>
          <button type="submit" className="btn-primary w-full">Create Ticket</button>
        </form>
      </Modal>

      {/* UPDATE TICKET MODAL */}
      <Modal
        open={Boolean(editTicket)}
        onClose={() => setEditTicket(null)}
        title={`Update ${editTicket?.ticket_number || ''}`}
        subtitle={editTicket?.title}
      >
        <form onSubmit={saveTicketUpdate} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold text-stone-600">Status</label>
              <select className="input-field" value={updateForm.status} onChange={(e) => setUpdateForm({ ...updateForm, status: e.target.value })}>
                {['open', 'in_progress', 'on_hold', 'resolved', 'closed'].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-stone-600">Priority</label>
              <select className="input-field" value={updateForm.priority} onChange={(e) => setUpdateForm({ ...updateForm, priority: e.target.value })}>
                {['low', 'medium', 'high', 'critical'].map((p) => <option key={p} value={p}>{titleCase(p)}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-stone-600">Assignee</label>
              <select className="input-field" value={updateForm.assigned_to} onChange={(e) => setUpdateForm({ ...updateForm, assigned_to: e.target.value })}>
                <option value="">Unassigned</option>
                {data.assignees.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-stone-600">Actual Cost</label>
              <input type="number" step="0.01" min="0" className="input-field" value={updateForm.actual_cost} onChange={(e) => setUpdateForm({ ...updateForm, actual_cost: e.target.value })} />
            </div>
            <div className="col-span-2">
              <label className="mb-1 block font-semibold text-stone-600">Vendor / Technician</label>
              <input className="input-field" value={updateForm.vendor_name} onChange={(e) => setUpdateForm({ ...updateForm, vendor_name: e.target.value })} />
            </div>
            <div className="col-span-2">
              <label className="mb-1 block font-semibold text-stone-600">Resolution Notes</label>
              <textarea rows={3} className="input-field" value={updateForm.resolution_notes} onChange={(e) => setUpdateForm({ ...updateForm, resolution_notes: e.target.value })} />
            </div>
          </div>
          <button type="submit" className="btn-primary w-full">Save Ticket Update</button>
        </form>
      </Modal>

      {/* ADD ASSET MODAL */}
      <Modal open={assetModal} onClose={() => setAssetModal(false)} title="Register Equipment Asset">
        <form onSubmit={createAsset} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <input required className="input-field" placeholder="Asset Code (e.g. EQ-010)" value={assetForm.asset_code} onChange={(e) => setAssetForm({ ...assetForm, asset_code: e.target.value })} />
            <select className="input-field" value={assetForm.category} onChange={(e) => setAssetForm({ ...assetForm, category: e.target.value })}>
              {(data.categories.length ? data.categories : ['Cooking', 'Refrigeration', 'HVAC', 'Plumbing', 'Electrical', 'POS Hardware', 'Furniture', 'Safety']).map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <input required className="input-field col-span-2" placeholder="Equipment Name" value={assetForm.name} onChange={(e) => setAssetForm({ ...assetForm, name: e.target.value })} />
            <input required className="input-field col-span-2" placeholder="Location (e.g. Hot Kitchen)" value={assetForm.location} onChange={(e) => setAssetForm({ ...assetForm, location: e.target.value })} />
            <input className="input-field" placeholder="Manufacturer" value={assetForm.manufacturer} onChange={(e) => setAssetForm({ ...assetForm, manufacturer: e.target.value })} />
            <input className="input-field" placeholder="Model Number" value={assetForm.model_number} onChange={(e) => setAssetForm({ ...assetForm, model_number: e.target.value })} />
            <div>
              <label className="mb-1 block text-stone-500">Warranty Expiry</label>
              <input type="date" className="input-field" value={assetForm.warranty_expiry} onChange={(e) => setAssetForm({ ...assetForm, warranty_expiry: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block text-stone-500">Next Service Date</label>
              <input type="date" className="input-field" value={assetForm.next_service_date} onChange={(e) => setAssetForm({ ...assetForm, next_service_date: e.target.value })} />
            </div>
          </div>
          <button type="submit" className="btn-primary w-full">Save Asset</button>
        </form>
      </Modal>

      {/* ADD PM SCHEDULE MODAL */}
      <Modal open={schedModal} onClose={() => setSchedModal(false)} title="Create Preventive Maintenance Schedule">
        <form onSubmit={createSchedule} className="space-y-3 text-xs">
          <select required className="input-field" value={schedForm.asset_id} onChange={(e) => setSchedForm({ ...schedForm, asset_id: e.target.value })}>
            <option value="">Select equipment asset *</option>
            {data.assets.map((a) => <option key={a.id} value={a.id}>{a.asset_code} — {a.name}</option>)}
          </select>
          <input required className="input-field" placeholder="Task title (e.g. Monthly coil cleaning)" value={schedForm.title} onChange={(e) => setSchedForm({ ...schedForm, title: e.target.value })} />
          <textarea rows={2} className="input-field" placeholder="Checklist steps..." value={schedForm.checklist} onChange={(e) => setSchedForm({ ...schedForm, checklist: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-stone-500">Frequency (days)</label>
              <input required type="number" min="1" className="input-field" value={schedForm.frequency_days} onChange={(e) => setSchedForm({ ...schedForm, frequency_days: Number(e.target.value) })} />
            </div>
            <div>
              <label className="mb-1 block text-stone-500">Next Due Date</label>
              <input required type="date" className="input-field" value={schedForm.next_due_date} onChange={(e) => setSchedForm({ ...schedForm, next_due_date: e.target.value })} />
            </div>
          </div>
          <button type="submit" className="btn-primary w-full">Create Schedule</button>
        </form>
      </Modal>
    </div>
  );
}
