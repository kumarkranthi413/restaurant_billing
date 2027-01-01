import React, { useState, useEffect, useCallback } from 'react';
import { Download, Calendar, RefreshCw } from 'lucide-react';
import api, { getErrorMessage } from '../../../shared/api';
import { useAuth } from '../../../shared/AuthContext';
import { useToast } from '../../../shared/ToastContext';
import { formatCurrency, formatDate, titleCase, exportToCsv } from '../../../shared/format';

export default function ReportsTab() {
  const { currency } = useAuth();
  const { showToast } = useToast();
  const todayStr = new Date().toISOString().slice(0, 10);
  const thirtyAgoStr = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);

  const [fromDate, setFromDate] = useState(thirtyAgoStr);
  const [toDate, setToDate] = useState(todayStr);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get(`/admin/reports/sales?from_date=${fromDate}&to_date=${toDate}`);
      setReport(data);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleExport = () => {
    if (!report) return;
    exportToCsv(
      `sales-report-${fromDate}-to-${toDate}.csv`,
      ['Date', 'Invoices', 'Gross Sales', 'Discounts', 'Tax', 'Net Revenue'],
      report.daily.map((d) => [d.day, d.invoice_count, d.gross_sales, d.discounts, d.tax_amount, d.net_revenue])
    );
    showToast('CSV report downloaded.');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-stone-900">Sales, Tax &amp; Cost Reports</h2>
          <p className="text-xs text-stone-500">GST breakdown, category performance, and maintenance spend</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-surface-border bg-white px-2.5 py-1.5 text-xs">
            <Calendar className="h-3.5 w-3.5 text-stone-400" />
            <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="focus:outline-none" />
            <span className="text-stone-400">→</span>
            <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="focus:outline-none" />
          </div>
          <button onClick={load} className="btn-secondary py-2 px-3 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Apply
          </button>
          <button onClick={handleExport} disabled={!report?.daily?.length} className="btn-primary py-2 px-3 text-xs">
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
        </div>
      </div>

      {report && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              ['Net Revenue', formatCurrency(report.summary.net_revenue, currency), `${report.summary.total_invoices} paid bills`],
              ['Gross Sales', formatCurrency(report.summary.gross_sales, currency), `Avg ${formatCurrency(report.summary.avg_bill, currency)}`],
              ['Total Discounts', formatCurrency(report.summary.total_discounts, currency), 'Promos & comps'],
              ['Total GST', formatCurrency(report.summary.total_tax, currency), `CGST ${formatCurrency(report.summary.total_cgst, currency)} · SGST ${formatCurrency(report.summary.total_sgst, currency)}`],
              ['Maint. Spend', formatCurrency(report.maintenance.maintenance_spend, currency), `${report.maintenance.tickets_closed} ticket(s) closed`],
            ].map(([label, val, sub]) => (
              <div key={label} className="card p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">{label}</div>
                <div className="mt-1 text-xl font-bold text-stone-900">{val}</div>
                <div className="mt-0.5 text-[11px] text-stone-500 truncate">{sub}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="card overflow-hidden">
              <div className="border-b border-surface-border px-5 py-3">
                <h3 className="text-sm font-bold text-stone-900">Revenue by Menu Category</h3>
              </div>
              <div className="divide-y divide-stone-100">
                {report.categories.map((c) => (
                  <div key={c.category} className="flex items-center justify-between px-5 py-2.5 text-xs">
                    <span className="font-semibold text-stone-900">{c.category}</span>
                    <div className="text-right">
                      <span className="font-bold">{formatCurrency(c.revenue, currency)}</span>
                      <span className="ml-2 text-stone-500">({c.qty_sold} sold)</span>
                    </div>
                  </div>
                ))}
                {!report.categories.length && <div className="p-6 text-center text-xs text-stone-400">No sales in selected range.</div>}
              </div>
            </div>

            <div className="card overflow-hidden">
              <div className="border-b border-surface-border px-5 py-3">
                <h3 className="text-sm font-bold text-stone-900">Collections by Payment Mode</h3>
              </div>
              <div className="divide-y divide-stone-100">
                {report.payments.map((p) => (
                  <div key={p.method} className="flex items-center justify-between px-5 py-2.5 text-xs">
                    <span className="font-semibold text-stone-900">{titleCase(p.method)}</span>
                    <div className="text-right">
                      <span className="font-bold">{formatCurrency(p.amount, currency)}</span>
                      <span className="ml-2 text-stone-500">({p.count} txns)</span>
                    </div>
                  </div>
                ))}
                {!report.payments.length && <div className="p-6 text-center text-xs text-stone-400">No payments in selected range.</div>}
              </div>
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="border-b border-surface-border px-5 py-3">
              <h3 className="text-sm font-bold text-stone-900">Daily Breakdown</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-muted/60 text-stone-500 uppercase tracking-wide">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5 text-right">Invoices</th>
                    <th className="px-4 py-2.5 text-right">Gross Sales</th>
                    <th className="px-4 py-2.5 text-right">Discounts</th>
                    <th className="px-4 py-2.5 text-right">Tax</th>
                    <th className="px-4 py-2.5 text-right">Net Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {report.daily.map((d) => (
                    <tr key={d.day}>
                      <td className="px-4 py-2.5 font-semibold text-stone-900">{formatDate(d.day)}</td>
                      <td className="px-4 py-2.5 text-right">{d.invoice_count}</td>
                      <td className="px-4 py-2.5 text-right">{formatCurrency(d.gross_sales, currency)}</td>
                      <td className="px-4 py-2.5 text-right text-emerald-700">{formatCurrency(d.discounts, currency)}</td>
                      <td className="px-4 py-2.5 text-right">{formatCurrency(d.tax_amount, currency)}</td>
                      <td className="px-4 py-2.5 text-right font-bold">{formatCurrency(d.net_revenue, currency)}</td>
                    </tr>
                  ))}
                  {!report.daily.length && (
                    <tr><td colSpan="6" className="px-4 py-8 text-center text-stone-400">No paid invoices in this period.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
