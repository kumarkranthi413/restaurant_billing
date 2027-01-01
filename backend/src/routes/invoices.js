const express = require('express');
const { query, withTransaction, logAudit } = require('../db/pool');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { asyncHandler, HttpError } = require('../middleware/errorHandler');
const { calculateTotals, syncOrderTotals, round2 } = require('../utils/billing');
const { requireFields, toPositiveInt, toPositiveNumber } = require('../utils/validation');

const router = express.Router();
const VALID_PAYMENT_METHODS = ['cash', 'card', 'upi', 'wallet', 'other'];

router.use(authenticateToken);

async function fetchInvoiceDetail(invoiceId, executor = { query }) {
  const invRes = await executor.query(
    `SELECT
       inv.*,
       o.order_number,
       o.order_type,
       o.guest_count,
       o.discount_type,
       o.discount_value,
       t.table_code,
       t.display_name AS table_name,
       u.full_name AS issued_by_name
     FROM invoices inv
     JOIN orders o ON o.id = inv.order_id
     LEFT JOIN dining_tables t ON t.id = o.table_id
     LEFT JOIN users u ON u.id = inv.issued_by
     WHERE inv.id = $1`,
    [invoiceId]
  );

  if (!invRes.rows.length) return null;
  const invoice = invRes.rows[0];

  const [itemsRes, paymentsRes, settingsRes] = await Promise.all([
    executor.query(
      `SELECT id, item_name, unit_price, quantity, line_total, is_veg, notes
       FROM order_items
       WHERE order_id = $1 AND status <> 'voided'
       ORDER BY id ASC`,
      [invoice.order_id]
    ),
    executor.query(
      `SELECT p.*, u.full_name AS received_by_name
       FROM payments p
       LEFT JOIN users u ON u.id = p.received_by
       WHERE p.invoice_id = $1
       ORDER BY p.paid_at ASC`,
      [invoiceId]
    ),
    executor.query('SELECT * FROM restaurant_settings WHERE id = 1'),
  ]);

  return {
    ...invoice,
    items: itemsRes.rows,
    payments: paymentsRes.rows,
    restaurant: settingsRes.rows[0] || null,
  };
}

// GET /api/invoices — List invoices with filters
router.get(
  '/',
  requireRole('admin', 'cashier'),
  asyncHandler(async (req, res) => {
    const { status, from_date, to_date, search, limit = 100 } = req.query;
    const conditions = [];
    const params = [];

    if (status && ['unpaid', 'partial', 'paid', 'voided'].includes(status)) {
      params.push(status);
      conditions.push(`inv.status = $${params.length}`);
    }
    if (from_date) {
      params.push(from_date);
      conditions.push(`inv.issued_at >= $${params.length}::date`);
    }
    if (to_date) {
      params.push(to_date);
      conditions.push(`inv.issued_at < ($${params.length}::date + interval '1 day')`);
    }
    if (search && String(search).trim()) {
      params.push(`%${String(search).trim()}%`);
      conditions.push(`(inv.invoice_number ILIKE $${params.length} OR o.order_number ILIKE $${params.length} OR COALESCE(inv.customer_name, '') ILIKE $${params.length})`);
    }

    const rowLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
    params.push(rowLimit);

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await query(
      `SELECT
         inv.*,
         o.order_number,
         o.order_type,
         t.table_code,
         u.full_name AS issued_by_name,
         COALESCE(pay.methods, ARRAY[]::text[]) AS payment_methods
       FROM invoices inv
       JOIN orders o ON o.id = inv.order_id
       LEFT JOIN dining_tables t ON t.id = o.table_id
       LEFT JOIN users u ON u.id = inv.issued_by
       LEFT JOIN LATERAL (
         SELECT array_agg(DISTINCT p.method) AS methods
         FROM payments p
         WHERE p.invoice_id = inv.id
       ) pay ON true
       ${whereClause}
       ORDER BY inv.issued_at DESC
       LIMIT $${params.length}`,
      params
    );

    res.json({ invoices: rows });
  })
);

// GET /api/invoices/:id — Detailed invoice + receipt data
router.get(
  '/:id',
  requireRole('admin', 'cashier', 'waiter'),
  asyncHandler(async (req, res) => {
    const id = toPositiveInt(req.params.id, 'invoice id');
    const invoice = await fetchInvoiceDetail(id);
    if (!invoice) throw new HttpError(404, 'Invoice not found.');
    res.json({ invoice });
  })
);

// POST /api/invoices/generate — Generate or refresh invoice from an order
router.post(
  '/generate',
  requireRole('admin', 'cashier'),
  asyncHandler(async (req, res) => {
    requireFields(req.body, ['order_id']);
    const orderId = toPositiveInt(req.body.order_id, 'order_id');
    const { customer_name, customer_phone } = req.body;

    const invoice = await withTransaction(async (client) => {
      const orderRes = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
      if (!orderRes.rows.length) throw new HttpError(404, 'Order not found.');
      const order = orderRes.rows[0];
      if (order.status === 'cancelled') {
        throw new HttpError(400, 'Cannot generate an invoice for a cancelled order.');
      }

      const itemsRes = await client.query(
        `SELECT unit_price, quantity, status FROM order_items WHERE order_id = $1 AND status <> 'voided'`,
        [orderId]
      );
      if (!itemsRes.rows.length) {
        throw new HttpError(400, 'Order has no billable items.');
      }

      const settingsRes = await client.query('SELECT * FROM restaurant_settings WHERE id = 1');
      const settings = settingsRes.rows[0] || { cgst_percent: 2.5, sgst_percent: 2.5, service_charge_percent: 0 };

      const totals = calculateTotals({
        items: itemsRes.rows,
        discountType: order.discount_type,
        discountValue: order.discount_value,
        settings,
      });

      await syncOrderTotals(client, orderId);

      // Check existing invoice for idempotency
      const existingRes = await client.query(
        'SELECT * FROM invoices WHERE order_id = $1 FOR UPDATE',
        [orderId]
      );

      let invoiceId;
      if (existingRes.rows.length) {
        const existing = existingRes.rows[0];
        if (existing.status === 'paid') {
          return fetchInvoiceDetail(existing.id, client);
        }
        await client.query(
          `UPDATE invoices
           SET customer_name = COALESCE($1, customer_name),
               customer_phone = COALESCE($2, customer_phone),
               subtotal = $3,
               discount_amount = $4,
               tax_rate_percent = $5,
               cgst_amount = $6,
               sgst_amount = $7,
               tax_amount = $8,
               service_charge = $9,
               round_off = $10,
               grand_total = $11
           WHERE id = $12`,
          [
            customer_name || order.customer_name || null,
            customer_phone || order.customer_phone || null,
            totals.subtotal,
            totals.discountAmount,
            totals.taxRatePercent,
            totals.cgstAmount,
            totals.sgstAmount,
            totals.taxAmount,
            totals.serviceCharge,
            totals.roundOff,
            totals.grandTotal,
            existing.id,
          ]
        );
        invoiceId = existing.id;
      } else {
        const seqRes = await client.query("SELECT nextval('invoice_number_seq') AS seq");
        const year = new Date().getFullYear();
        const invoiceNumber = `INV-${year}-${String(seqRes.rows[0].seq).padStart(5, '0')}`;

        const insRes = await client.query(
          `INSERT INTO invoices
             (invoice_number, order_id, customer_name, customer_phone, subtotal, discount_amount,
              tax_rate_percent, cgst_amount, sgst_amount, tax_amount, service_charge, round_off,
              grand_total, status, issued_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'unpaid', $14)
           RETURNING id`,
          [
            invoiceNumber,
            orderId,
            customer_name || order.customer_name || null,
            customer_phone || order.customer_phone || null,
            totals.subtotal,
            totals.discountAmount,
            totals.taxRatePercent,
            totals.cgstAmount,
            totals.sgstAmount,
            totals.taxAmount,
            totals.serviceCharge,
            totals.roundOff,
            totals.grandTotal,
            req.user.id,
          ]
        );
        invoiceId = insRes.rows[0].id;

        await logAudit(client, {
          userId: req.user.id,
          action: 'GENERATE_INVOICE',
          entityType: 'invoice',
          entityId: invoiceId,
          details: { invoice_number: invoiceNumber, order_id: orderId, grand_total: totals.grandTotal },
        });
      }

      await client.query(`UPDATE orders SET status = 'billed' WHERE id = $1 AND status <> 'paid'`, [orderId]);
      if (order.table_id) {
        await client.query(`UPDATE dining_tables SET status = 'billing' WHERE id = $1`, [order.table_id]);
      }

      return fetchInvoiceDetail(invoiceId, client);
    });

    res.status(201).json({ invoice });
  })
);

// POST /api/invoices/:id/payments — Record payment(s) and settle order & free table when fully paid
router.post(
  '/:id/payments',
  requireRole('admin', 'cashier'),
  asyncHandler(async (req, res) => {
    const invoiceId = toPositiveInt(req.params.id, 'invoice id');
    const paymentList = Array.isArray(req.body.payments)
      ? req.body.payments
      : [{ method: req.body.method, amount: req.body.amount, reference_no: req.body.reference_no }];

    if (!paymentList.length) {
      throw new HttpError(400, 'At least one payment entry is required.');
    }

    for (const p of paymentList) {
      if (!VALID_PAYMENT_METHODS.includes(p.method)) {
        throw new HttpError(400, `Invalid payment method "${p.method}". Allowed: ${VALID_PAYMENT_METHODS.join(', ')}`);
      }
      toPositiveNumber(p.amount, 'payment amount');
    }

    const invoice = await withTransaction(async (client) => {
      const invRes = await client.query('SELECT * FROM invoices WHERE id = $1 FOR UPDATE', [invoiceId]);
      if (!invRes.rows.length) throw new HttpError(404, 'Invoice not found.');
      const inv = invRes.rows[0];
      if (inv.status === 'paid') throw new HttpError(400, 'Invoice is already paid in full.');
      if (inv.status === 'voided') throw new HttpError(400, 'Cannot record payment on a voided invoice.');

      let newlyPaid = 0;
      for (const p of paymentList) {
        const amt = round2(p.amount);
        newlyPaid = round2(newlyPaid + amt);
        await client.query(
          `INSERT INTO payments (invoice_id, method, amount, reference_no, received_by)
           VALUES ($1, $2, $3, $4, $5)`,
          [invoiceId, p.method, amt, p.reference_no ? String(p.reference_no).trim() : null, req.user.id]
        );
      }

      const totalPaid = round2(Number(inv.paid_amount) + newlyPaid);
      const grandTotal = round2(inv.grand_total);
      const isPaidInFull = totalPaid + 0.01 >= grandTotal;
      const nextStatus = isPaidInFull ? 'paid' : 'partial';

      await client.query(
        `UPDATE invoices
         SET paid_amount = $1,
             status = $2,
             paid_at = CASE WHEN $2 = 'paid' THEN now() ELSE paid_at END
         WHERE id = $3`,
        [Math.min(totalPaid, grandTotal), nextStatus, invoiceId]
      );

      if (isPaidInFull) {
        const orderRes = await client.query(
          `UPDATE orders SET status = 'paid', closed_at = now() WHERE id = $1 RETURNING table_id`,
          [inv.order_id]
        );
        await client.query(
          `UPDATE kot_tickets SET status = 'served', served_at = COALESCE(served_at, now())
           WHERE order_id = $1 AND status <> 'cancelled'`,
          [inv.order_id]
        );
        await client.query(
          `UPDATE order_items SET status = 'served' WHERE order_id = $1 AND status NOT IN ('voided', 'served')`,
          [inv.order_id]
        );

        if (orderRes.rows.length && orderRes.rows[0].table_id) {
          const nextTableStatus = req.body.mark_cleaning ? 'cleaning' : 'available';
          await client.query(
            `UPDATE dining_tables SET status = $1, active_order_id = NULL WHERE id = $2`,
            [nextTableStatus, orderRes.rows[0].table_id]
          );
        }
      }

      await logAudit(client, {
        userId: req.user.id,
        action: isPaidInFull ? 'SETTLE_INVOICE' : 'PARTIAL_PAYMENT',
        entityType: 'invoice',
        entityId: invoiceId,
        details: { invoice_number: inv.invoice_number, paid_now: newlyPaid, total_paid: totalPaid },
      });

      return fetchInvoiceDetail(invoiceId, client);
    });

    res.json({ invoice });
  })
);

module.exports = router;
