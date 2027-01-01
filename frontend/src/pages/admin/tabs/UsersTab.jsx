import React, { useState, useEffect, useCallback } from 'react';
import { UserPlus, Shield } from 'lucide-react';
import api, { getErrorMessage } from '../../../shared/api';
import { useToast } from '../../../shared/ToastContext';
import Modal from '../../../shared/Modal';
import { formatDateTime } from '../../../shared/format';
import { ROLE_BADGE_STYLES, ROLE_LABELS } from '../../../shared/constants';

export default function UsersTab() {
  const { showToast } = useToast();
  const [users, setUsers] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ full_name: '', email: '', phone: '', role: 'waiter', password: '' });

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/admin/users');
      setUsers(data.users);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const createUser = async (e) => {
    e.preventDefault();
    try {
      await api.post('/admin/users', form);
      setModalOpen(false);
      setForm({ full_name: '', email: '', phone: '', role: 'waiter', password: '' });
      showToast('Staff account created.');
      load();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const toggleActive = async (u) => {
    try {
      await api.patch(`/admin/users/${u.id}`, { is_active: !u.is_active });
      showToast(`${u.full_name} ${!u.is_active ? 'activated' : 'deactivated'}.`);
      load();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const changeRole = async (u, role) => {
    try {
      await api.patch(`/admin/users/${u.id}`, { role });
      showToast(`Updated role for ${u.full_name} to ${ROLE_LABELS[role]}.`);
      load();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-stone-900">Staff &amp; Role-Based Access</h2>
          <p className="text-xs text-stone-500">Manage accounts across Admin, Cashier, Waiter, Kitchen, and Maintenance</p>
        </div>
        <button onClick={() => setModalOpen(true)} className="btn-primary text-xs py-2">
          <UserPlus className="h-3.5 w-3.5" /> Add Staff Member
        </button>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-surface-muted/60 text-stone-500 uppercase tracking-wide">
              <tr>
                <th className="px-4 py-2.5">Name</th>
                <th className="px-4 py-2.5">Email</th>
                <th className="px-4 py-2.5">Role</th>
                <th className="px-4 py-2.5">Last Login</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-stone-50/70">
                  <td className="px-4 py-3 font-bold text-stone-900">{u.full_name}</td>
                  <td className="px-4 py-3 text-stone-600">{u.email}</td>
                  <td className="px-4 py-3">
                    <select
                      className={`rounded-full border-0 px-2.5 py-1 text-[11px] font-bold cursor-pointer ${ROLE_BADGE_STYLES[u.role] || 'bg-stone-100'}`}
                      value={u.role}
                      onChange={(e) => changeRole(u, e.target.value)}
                    >
                      {Object.entries(ROLE_LABELS).map(([val, label]) => (
                        <option key={val} value={val}>{label}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3 text-stone-500">{formatDateTime(u.last_login_at)}</td>
                  <td className="px-4 py-3">
                    <span className={`badge ${u.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-stone-200 text-stone-600'}`}>
                      {u.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => toggleActive(u)} className="btn-secondary py-1.5 px-2.5 text-xs">
                      {u.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* RBAC reference */}
      <div className="card p-4">
        <div className="flex items-center gap-2 text-xs font-bold text-stone-900 mb-2">
          <Shield className="h-4 w-4 text-violet-600" /> Access Control Summary
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 text-[11px] text-stone-600">
          {[
            ['Admin', 'Full access to POS, Kitchen, Menu, Inventory, Maintenance, Reports & Users.'],
            ['Cashier', 'POS ordering, discounts, invoice generation, split payments & receipts.'],
            ['Waiter', 'Floor plan, order taking, table transfers, KOT fire & issue reporting.'],
            ['Kitchen', 'Live KDS / KOT queue, item prep states & 86 menu availability toggle.'],
            ['Maintenance', 'Equipment registry, breakdown tickets & preventive PM schedules.'],
          ].map(([r, desc]) => (
            <div key={r} className="rounded-xl bg-surface-muted/70 p-2.5">
              <div className="font-bold text-stone-900">{r}</div>
              <div className="mt-0.5 leading-snug">{desc}</div>
            </div>
          ))}
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Staff Account" maxWidth="max-w-md">
        <form onSubmit={createUser} className="space-y-3 text-xs">
          <input required className="input-field" placeholder="Full Name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
          <input required type="email" className="input-field" placeholder="Email Address" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <input className="input-field" placeholder="Phone (optional)" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <select className="input-field" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            {Object.entries(ROLE_LABELS).map(([val, label]) => (
              <option key={val} value={val}>{label}</option>
            ))}
          </select>
          <input required type="password" minLength={6} className="input-field" placeholder="Temporary password (min 6 chars)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <button type="submit" className="btn-primary w-full">Create Account</button>
        </form>
      </Modal>
    </div>
  );
}
