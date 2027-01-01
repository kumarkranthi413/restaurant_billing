import React, { useState, useEffect, useCallback } from 'react';
import {
  TrendingUp,
  Receipt,
  AlertTriangle,
  Wrench,
  UtensilsCrossed,
  ShoppingBag,
  RefreshCw,
} from 'lucide-react';
import api, { getErrorMessage } from '../../../shared/api';
import { useAuth } from '../../../shared/AuthContext';
import { useToast } from '../../../shared/ToastContext';
import { formatCurrency, formatShortCurrency, titleCase } from '../../../shared/format';

export default function OverviewTab({ onNavigateTab }) {
  const { currency } = useAuth();
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/dashboard');
      setData(res.data);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load dashboard.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !data) {
    return <div className="card p-10 text-center text-sm text-stone-500">Loading analytics...</div>;
  }
  if (!data) return null;

  const maxRev = Math.max(1, ...data.daily_revenue.map((d) => Number(d.revenue)));
  const totalTables = data.tables.reduce((s, t) => s + t.count, 0);
  const occupiedTables = data.tables.filter((t) => ['occupied', 'billing'].includes(t.status)).reduce((s, t) => s + t.count, 0);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-stone-900">Today&apos;s Operations</h2>
          <p className="text-xs text-stone-500">Live snapshot across billing, dining floor, stock, and equipment upkeep</p>
        </div>
        <button onClick={load} className="btn-secondary py-2 px-3 text-xs">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-500">Today&apos;s Revenue</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-bold text-stone-900">
            {formatCurrency(data.today.revenue, currency)}
          </div>
          <div className="mt-1 text-xs text-stone-500">
            {data.today.paid_invoices} paid invoice(s) · Avg {formatShortCurrency(data.today.avg_bill, currency)}
          </div>
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-500">Open Orders</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <ShoppingBag className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-bold text-stone-900">{data.active_orders.active_orders}</div>
          <div className="mt-1 text-xs text-stone-500">
            Value {formatCurrency(data.active_orders.open_value, currency)} · {occupiedTables}/{totalTables} tables occupied
          </div>
        </div>

        <div className="card p-4 cursor-pointer hover:border-amber-300 transition" onClick={() => onNavigateTab('inventory')}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-500">Low Stock Alerts</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <AlertTriangle className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-700">{data.low_stock_items.length}</div>
          <div className="mt-1 text-xs text-stone-500">Ingredients at or below reorder level</div>
        </div>

        <div className="card p-4 cursor-pointer hover:border-rose-300 transition" onClick={() => onNavigateTab('maintenance')}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-500">Maintenance Tickets</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
              <Wrench className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-bold text-stone-900">
            {data.maintenance.open_tickets + data.maintenance.in_progress_tickets}
          </div>
          <div className="mt-1 text-xs text-stone-500">
            {data.maintenance.urgent_tickets} urgent · Month spend {formatShortCurrency(data.maintenance.month_cost, currency)}
          </div>
        </div>
      </div>

      {/* 7-day Revenue Chart + Payment Mix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 card p-5">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="text-sm font-bold text-stone-900">7-Day Revenue Trend</h3>
              <p className="text-xs text-stone-500">Settled invoices per day</p>
            </div>
            <Receipt className="h-4 w-4 text-stone-400" />
          </div>
          <div className="grid grid-cols-7 gap-2 sm:gap-3 items-end h-48 pt-4">
            {data.daily_revenue.map((day) => {
              const rev = Number(day.revenue);
              const pct = Math.max(4, Math.round((rev / maxRev) * 100));
              const label = new Date(day.day).toLocaleDateString('en-IN', { weekday: 'short' });
              return (
                <div key={day.day} className="flex flex-col items-center h-full justify-end gap-1.5 group">
                  <div className="text-[10px] font-bold text-stone-600 opacity-0 group-hover:opacity-100 transition whitespace-nowrap">
                    {formatShortCurrency(rev, currency)}
                  </div>
                  <div className="w-full max-w-[48px] flex-1 flex items-end">
                    <div
                      className={`w-full rounded-t-xl transition-all ${rev > 0 ? 'bg-brand-500 group-hover:bg-brand-600' : 'bg-stone-200'}`}
                      style={{ height: `${rev > 0 ? pct : 4}%` }}
                      title={`${label}: ${formatCurrency(rev, currency)} (${day.invoices} bills)`}
                    />
                  </div>
                  <div className="text-[11px] font-semibold text-stone-500">{label}</div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-4 card p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-stone-900">Payment Mix (30d)</h3>
            <p className="text-xs text-stone-500">Collected payments by mode</p>
          </div>
          <div className="space-y-3">
            {(() => {
              const total = data.payment_breakdown.reduce((s, p) => s + Number(p.total), 0) || 1;
              const colors = { upi: 'bg-violet-500', card: 'bg-sky-500', cash: 'bg-emerald-500', wallet: 'bg-amber-500', other: 'bg-stone-400' };
              return data.payment_breakdown.length ? (
                data.payment_breakdown.map((p) => {
                  const share = Math.round((Number(p.total) / total) * 100);
                  return (
                    <div key={p.method} className="space-y-1">
                      <div className="flex justify-between text-xs font-semibold">
                        <span className="text-stone-700">{titleCase(p.method)} ({p.count})</span>
                        <span className="text-stone-900">{formatShortCurrency(p.total, currency)} · {share}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-surface-muted overflow-hidden">
                        <div className={`h-full rounded-full ${colors[p.method] || 'bg-brand-500'}`} style={{ width: `${share}%` }} />
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="py-6 text-center text-xs text-stone-400">No payments recorded yet.</div>
              );
            })()}
          </div>
        </div>
      </div>

      {/* Bottom: Top Selling Items + Low Stock */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card overflow-hidden">
          <div className="border-b border-surface-border px-5 py-3.5 flex items-center justify-between">
            <h3 className="text-sm font-bold text-stone-900 flex items-center gap-2">
              <UtensilsCrossed className="h-4 w-4 text-brand-600" />
              Top Selling Items (30d)
            </h3>
            <button onClick={() => onNavigateTab('menu')} className="text-xs font-semibold text-brand-700 hover:underline">
              Manage Menu
            </button>
          </div>
          <div className="divide-y divide-stone-100">
            {data.top_items.map((item, idx) => (
              <div key={item.item_name} className="flex items-center justify-between px-5 py-3 text-xs">
                <div className="flex items-center gap-3">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-surface-muted font-bold text-stone-600">
                    {idx + 1}
                  </span>
                  <span className="font-semibold text-stone-900">{item.item_name}</span>
                </div>
                <div className="text-right">
                  <div className="font-bold text-stone-900">{formatCurrency(item.revenue, currency)}</div>
                  <div className="text-[11px] text-stone-500">{item.qty_sold} sold</div>
                </div>
              </div>
            ))}
            {!data.top_items.length && (
              <div className="p-8 text-center text-xs text-stone-400">No sales data yet.</div>
            )}
          </div>
        </div>

        <div className="card overflow-hidden">
          <div className="border-b border-surface-border px-5 py-3.5 flex items-center justify-between">
            <h3 className="text-sm font-bold text-stone-900 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              Inventory Reorder Alerts
            </h3>
            <button onClick={() => onNavigateTab('inventory')} className="text-xs font-semibold text-brand-700 hover:underline">
              Restock
            </button>
          </div>
          <div className="divide-y divide-stone-100">
            {data.low_stock_items.map((item) => (
              <div key={item.id} className="flex items-center justify-between px-5 py-3 text-xs">
                <div>
                  <div className="font-semibold text-stone-900">{item.name}</div>
                  <div className="text-[11px] text-stone-500">{item.sku} · {item.category}</div>
                </div>
                <div className="text-right">
                  <span className="badge bg-amber-100 text-amber-800">
                    {Number(item.current_stock)} / {Number(item.reorder_level)} {item.unit}
                  </span>
                </div>
              </div>
            ))}
            {!data.low_stock_items.length && (
              <div className="p-8 text-center text-xs text-emerald-700 font-medium">
                All active ingredients are comfortably above reorder levels.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
