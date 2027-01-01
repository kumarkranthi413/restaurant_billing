import React, { useState, useEffect, useCallback } from 'react';
import {
  ChefHat,
  Clock,
  Flame,
  CheckCircle2,
  RefreshCw,
  Bell,
  BellOff,
  Utensils,
  AlertTriangle,
} from 'lucide-react';
import Layout from '../../shared/Layout';
import api, { getErrorMessage } from '../../shared/api';
import { useAuth } from '../../shared/AuthContext';
import { useToast } from '../../shared/ToastContext';
import { elapsedMinutes, titleCase } from '../../shared/format';
import { STATIONS } from '../../shared/constants';

export default function KitchenPage() {
  const { hasRole } = useAuth();
  const { showToast } = useToast();
  const canPrep = hasRole('admin', 'kitchen');

  const [tickets, setTickets] = useState([]);
  const [stats, setStats] = useState({ queued: 0, preparing: 0, ready: 0, served_today: 0, avg_prep_minutes: null });
  const [stationFilter, setStationFilter] = useState('All');
  const [showServed, setShowServed] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [loading, setLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuItems, setMenuItems] = useState([]);

  const loadQueue = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const params = new URLSearchParams();
      if (stationFilter !== 'All') params.set('station', stationFilter);
      if (showServed) params.set('include_served', 'true');
      const { data } = await api.get(`/kitchen/queue?${params.toString()}`);
      setTickets(data.tickets);
      setStats(data.stats);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load kitchen queue.'), 'error');
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [stationFilter, showServed, showToast]);

  const loadMenuAvailability = async () => {
    try {
      const { data } = await api.get('/menu');
      setMenuItems(data.items);
      setMenuOpen(true);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => loadQueue(true), 10000);
    return () => clearInterval(interval);
  }, [autoRefresh, loadQueue]);

  const bumpTicket = async (ticket, nextStatus) => {
    try {
      await api.patch(`/kitchen/tickets/${ticket.id}/status`, { status: nextStatus });
      showToast(`${ticket.kot_number} → ${titleCase(nextStatus)}`);
      loadQueue(true);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const toggleItemReady = async (item) => {
    if (!canPrep) return;
    const nextStatus = item.status === 'ready' ? 'preparing' : 'ready';
    try {
      await api.patch(`/kitchen/items/${item.id}/status`, { status: nextStatus });
      loadQueue(true);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const toggle86Item = async (item) => {
    try {
      await api.patch(`/menu/items/${item.id}/availability`, { is_available: !item.is_available });
      setMenuItems((prev) =>
        prev.map((m) => (m.id === item.id ? { ...m, is_available: !m.is_available } : m))
      );
      showToast(`${item.name} marked ${!item.is_available ? 'Available' : "86'd (Out)"}`);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const urgencyStyle = (ticket) => {
    if (ticket.status === 'served') return 'border-stone-200 bg-stone-50 opacity-75';
    if (ticket.status === 'ready') return 'border-emerald-300 bg-emerald-50/40';
    const mins = elapsedMinutes(ticket.created_at);
    if (ticket.priority === 'rush' || mins >= 20) return 'border-rose-400 bg-rose-50/40';
    if (mins >= 10) return 'border-amber-300 bg-amber-50/40';
    return 'border-surface-border bg-white';
  };

  const headerColor = (ticket) => {
    if (ticket.status === 'ready') return 'bg-emerald-600 text-white';
    if (ticket.status === 'served') return 'bg-stone-500 text-white';
    if (ticket.priority === 'rush') return 'bg-rose-600 text-white';
    const mins = elapsedMinutes(ticket.created_at);
    if (mins >= 20) return 'bg-rose-600 text-white';
    if (ticket.status === 'preparing') return 'bg-amber-600 text-white';
    return 'bg-stone-900 text-white';
  };

  const rightControls = (
    <div className="flex items-center gap-2">
      {canPrep && (
        <button onClick={loadMenuAvailability} className="btn-secondary py-1.5 px-3 text-xs">
          <Utensils className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">86 / Stock</span>
        </button>
      )}
      <button
        onClick={() => setAutoRefresh((v) => !v)}
        className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
          autoRefresh ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-surface-border bg-white text-stone-500'
        }`}
        title="Auto-refresh every 10s"
      >
        {autoRefresh ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
        <span className="hidden sm:inline">{autoRefresh ? 'Live' : 'Paused'}</span>
      </button>
    </div>
  );

  return (
    <Layout rightSlot={rightControls}>
      {/* KDS KPI Row */}
      <div className="mb-4 grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Queued', value: stats.queued, color: 'text-stone-900' },
          { label: 'Preparing', value: stats.preparing, color: 'text-amber-700' },
          { label: 'Ready', value: stats.ready, color: 'text-emerald-700' },
          { label: 'Served Today', value: stats.served_today, color: 'text-sky-700' },
          { label: 'Avg Prep', value: stats.avg_prep_minutes ? `${stats.avg_prep_minutes}m` : '—', color: 'text-violet-700' },
        ].map((kpi) => (
          <div key={kpi.label} className="card px-4 py-3">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">{kpi.label}</div>
            <div className={`mt-0.5 text-2xl font-bold ${kpi.color}`}>{kpi.value}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {['All', ...STATIONS].map((st) => (
            <button
              key={st}
              onClick={() => setStationFilter(st)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                stationFilter === st
                  ? 'bg-stone-900 text-white'
                  : 'border border-surface-border bg-white text-stone-600 hover:bg-stone-100'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 cursor-pointer">
            <input
              type="checkbox"
              checked={showServed}
              onChange={(e) => setShowServed(e.target.checked)}
              className="rounded border-stone-300"
            />
            Show served
          </label>
          <button onClick={() => loadQueue(false)} className="btn-secondary py-1.5 px-2.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Ticket Grid */}
      {tickets.length === 0 ? (
        <div className="card flex flex-col items-center justify-center py-16 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <ChefHat className="h-7 w-7" />
          </div>
          <h3 className="mt-3 text-base font-bold text-stone-900">All caught up!</h3>
          <p className="mt-1 text-xs text-stone-500">No active KOT tickets waiting in the kitchen queue.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 items-start">
          {tickets.map((ticket) => {
            const mins = elapsedMinutes(ticket.created_at);
            return (
              <div key={ticket.id} className={`rounded-2xl border-2 overflow-hidden shadow-soft ${urgencyStyle(ticket)}`}>
                <div className={`px-4 py-2.5 flex items-start justify-between ${headerColor(ticket)}`}>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-bold">{ticket.kot_number}</span>
                      {ticket.priority === 'rush' && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-white/25 px-1.5 py-0.5 text-[10px] font-bold">
                          <AlertTriangle className="h-2.5 w-2.5" /> RUSH
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] opacity-90">
                      {ticket.table_code ? `Table ${ticket.table_code}` : titleCase(ticket.order_type)} · {ticket.station}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="inline-flex items-center gap-1 text-xs font-bold">
                      <Clock className="h-3 w-3" /> {mins}m
                    </div>
                    <div className="text-[10px] opacity-80">{ticket.order_number}</div>
                  </div>
                </div>

                <div className="p-3.5 space-y-2">
                  {(ticket.notes || ticket.order_notes) && (
                    <div className="space-y-1.5">
                      {ticket.order_notes && (
                        <div className="rounded-lg bg-amber-100/80 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
                          Order note: {ticket.order_notes}
                        </div>
                      )}
                      {ticket.notes && ticket.notes !== ticket.order_notes && (
                        <div className="rounded-lg bg-brand-50 px-2.5 py-1.5 text-[11px] font-medium text-brand-800">
                          KOT note: {ticket.notes}
                        </div>
                      )}
                    </div>
                  )}

                  <ul className="divide-y divide-stone-100">
                    {(ticket.items || []).map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => toggleItemReady(item)}
                          disabled={!canPrep || ticket.status === 'served'}
                          className="w-full flex items-start justify-between gap-2 py-2 text-left transition hover:bg-stone-50/80 rounded-lg px-1"
                        >
                          <div className="flex items-start gap-2 min-w-0">
                            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-stone-900 text-[11px] font-bold text-white">
                              {item.quantity}
                            </span>
                            <div className="min-w-0">
                              <div className={`text-sm font-semibold leading-snug ${
                                item.status === 'ready' || item.status === 'served'
                                  ? 'line-through text-stone-400'
                                  : 'text-stone-900'
                              }`}>
                                {item.item_name}
                              </div>
                              {item.notes && (
                                <div className="text-[11px] font-medium text-brand-700">{item.notes}</div>
                              )}
                            </div>
                          </div>
                          {item.status === 'ready' || item.status === 'served' ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                          ) : (
                            <span className="h-4 w-4 rounded border border-stone-300 shrink-0 mt-0.5" />
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="border-t border-stone-200/70 bg-white/70 p-2.5 flex gap-2">
                  {ticket.status === 'queued' && canPrep && (
                    <button
                      onClick={() => bumpTicket(ticket, 'preparing')}
                      className="btn-primary flex-1 py-2 text-xs bg-amber-600 hover:bg-amber-700"
                    >
                      <Flame className="h-3.5 w-3.5" />
                      Start Preparing
                    </button>
                  )}
                  {(ticket.status === 'queued' || ticket.status === 'preparing') && canPrep && (
                    <button
                      onClick={() => bumpTicket(ticket, 'ready')}
                      className="btn-primary flex-1 py-2 text-xs bg-emerald-600 hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Mark Ready
                    </button>
                  )}
                  {ticket.status === 'ready' && (
                    <button
                      onClick={() => bumpTicket(ticket, 'served')}
                      className="btn-primary flex-1 py-2 text-xs bg-stone-900 hover:bg-stone-800"
                    >
                      Bump Served
                    </button>
                  )}
                  {ticket.status === 'served' && (
                    <div className="w-full py-1 text-center text-xs font-semibold text-stone-400">
                      Completed
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Quick 86 / Availability Drawer */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-stone-900/40 backdrop-blur-[1px]">
          <div className="w-full max-w-md bg-white h-full shadow-elevated flex flex-col">
            <div className="flex items-center justify-between border-b border-surface-border px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-stone-900">Menu Item Availability (86)</h3>
                <p className="text-xs text-stone-500">Toggle sold-out items instantly across POS</p>
              </div>
              <button onClick={() => setMenuOpen(false)} className="btn-secondary py-1.5 px-3 text-xs">Done</button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-stone-100 px-5">
              {menuItems.map((item) => (
                <div key={item.id} className="flex items-center justify-between py-3 gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-stone-900 truncate">{item.name}</div>
                    <div className="text-xs text-stone-500">{item.category_name} · {item.station}</div>
                  </div>
                  <button
                    onClick={() => toggle86Item(item)}
                    className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                      item.is_available
                        ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                        : 'bg-rose-100 text-rose-700 hover:bg-rose-200'
                    }`}
                  >
                    {item.is_available ? 'In Stock' : "86'd"}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}
