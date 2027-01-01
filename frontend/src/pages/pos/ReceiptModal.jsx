import React from 'react';
import { Printer, CheckCircle2 } from 'lucide-react';
import Modal from '../../shared/Modal';
import { formatCurrency, formatDateTime, titleCase } from '../../shared/format';

export default function ReceiptModal({ open, onClose, invoice, currency = '₹' }) {
  if (!invoice) return null;

  const rest = invoice.restaurant || {};
  const balance = Math.max(0, Number(invoice.grand_total) - Number(invoice.paid_amount));

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Invoice ${invoice.invoice_number}`}
      subtitle={`Order ${invoice.order_number} · ${formatDateTime(invoice.issued_at)}`}
      maxWidth="max-w-md"
    >
      <div
        id="printable-receipt"
        className="mx-auto rounded-xl border border-dashed border-stone-300 bg-white p-5 font-mono text-xs text-stone-800"
      >
        <div className="text-center border-b border-dashed border-stone-300 pb-3">
          <div className="text-base font-bold text-stone-900">
            {rest.restaurant_name || 'Saffron & Hearth Bistro'}
          </div>
          {rest.address && <div className="mt-0.5 text-[11px] text-stone-600">{rest.address}</div>}
          {rest.phone && <div className="text-[11px] text-stone-600">Tel: {rest.phone}</div>}
          {rest.gstin && <div className="text-[11px] font-semibold text-stone-700 mt-0.5">GSTIN: {rest.gstin}</div>}
        </div>

        <div className="grid grid-cols-2 gap-y-1 border-b border-dashed border-stone-300 py-2.5 text-[11px]">
          <div>
            <span className="text-stone-500">Inv: </span>
            <strong>{invoice.invoice_number}</strong>
          </div>
          <div className="text-right">
            <span className="text-stone-500">Ord: </span>
            <strong>{invoice.order_number}</strong>
          </div>
          <div>
            <span className="text-stone-500">Type: </span>
            {titleCase(invoice.order_type)} {invoice.table_code ? `(${invoice.table_code})` : ''}
          </div>
          <div className="text-right">{formatDateTime(invoice.issued_at)}</div>
          {invoice.customer_name && (
            <div className="col-span-2">
              <span className="text-stone-500">Guest: </span>
              {invoice.customer_name} {invoice.customer_phone ? `· ${invoice.customer_phone}` : ''}
            </div>
          )}
        </div>

        <div className="border-b border-dashed border-stone-300 py-2.5">
          <div className="flex justify-between font-bold text-stone-900 pb-1.5">
            <span>Item</span>
            <span>Qty × Rate = Amt</span>
          </div>
          <div className="space-y-1.5">
            {(invoice.items || []).map((item) => (
              <div key={item.id} className="flex justify-between gap-2">
                <span className="truncate flex-1">{item.item_name}</span>
                <span className="shrink-0 text-right">
                  {item.quantity} × {Number(item.unit_price).toFixed(0)} = {Number(item.line_total).toFixed(2)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-1 border-b border-dashed border-stone-300 py-2.5 text-[11px]">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span>{formatCurrency(invoice.subtotal, currency)}</span>
          </div>
          {Number(invoice.discount_amount) > 0 && (
            <div className="flex justify-between text-emerald-700">
              <span>Discount</span>
              <span>-{formatCurrency(invoice.discount_amount, currency)}</span>
            </div>
          )}
          {Number(invoice.service_charge) > 0 && (
            <div className="flex justify-between">
              <span>Service Charge</span>
              <span>{formatCurrency(invoice.service_charge, currency)}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span>CGST ({(Number(invoice.tax_rate_percent || 5) / 2).toFixed(2)}%)</span>
            <span>{formatCurrency(invoice.cgst_amount, currency)}</span>
          </div>
          <div className="flex justify-between">
            <span>SGST ({(Number(invoice.tax_rate_percent || 5) / 2).toFixed(2)}%)</span>
            <span>{formatCurrency(invoice.sgst_amount, currency)}</span>
          </div>
          {Number(invoice.round_off) !== 0 && (
            <div className="flex justify-between">
              <span>Round Off</span>
              <span>{formatCurrency(invoice.round_off, currency)}</span>
            </div>
          )}
          <div className="flex justify-between border-t border-stone-300 pt-1.5 text-sm font-bold text-stone-900">
            <span>Grand Total</span>
            <span>{formatCurrency(invoice.grand_total, currency)}</span>
          </div>
        </div>

        {(invoice.payments || []).length > 0 && (
          <div className="border-b border-dashed border-stone-300 py-2 text-[11px] space-y-1">
            <div className="font-bold text-stone-700">Payments Received</div>
            {invoice.payments.map((p) => (
              <div key={p.id} className="flex justify-between">
                <span>
                  {titleCase(p.method)} {p.reference_no ? `(${p.reference_no})` : ''}
                </span>
                <span>{formatCurrency(p.amount, currency)}</span>
              </div>
            ))}
            {balance > 0.01 && (
              <div className="flex justify-between font-bold text-rose-600 pt-1">
                <span>Balance Due</span>
                <span>{formatCurrency(balance, currency)}</span>
              </div>
            )}
          </div>
        )}

        <div className="pt-3 text-center text-[11px] text-stone-600">
          {invoice.status === 'paid' && (
            <div className="mb-1 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 font-bold text-emerald-700">
              <CheckCircle2 className="h-3 w-3" /> PAID IN FULL
            </div>
          )}
          <p className="mt-1">{rest.receipt_footer || 'Thank you for dining with us!'}</p>
        </div>
      </div>

      <div className="mt-4 flex gap-2">
        <button onClick={() => window.print()} className="btn-primary flex-1">
          <Printer className="h-4 w-4" />
          Print Receipt
        </button>
        <button onClick={onClose} className="btn-secondary">
          Close
        </button>
      </div>
    </Modal>
  );
}
