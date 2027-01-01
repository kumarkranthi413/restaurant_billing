const express = require('express');
const { query, withTransaction, logAudit } = require('../db/pool');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { asyncHandler, HttpError } = require('../middleware/errorHandler');
const { requireFields, toPositiveInt } = require('../utils/validation');

const router = express.Router();
router.use(authenticateToken);
router.use(requireRole('admin', 'kitchen', 'waiter', 'cashier'));

// GET /api/kitchen/queue — Live KOT tickets with their items
router.get(
  '/queue',
  asyncHandler(async (req, res) => {
    const { station, include_served } = req.query;
    const conditions = [];
    const params = [];

    if (include_served === 'true') {
      conditions.push(`k.status IN ('queued', 'preparing', 'ready', 'served')`);
      conditions.push(`k.created_at >= now() - interval '6 hours'`);
    } else {
      conditions.push(`k.status IN ('queued', 'preparing', 'ready')`);
    }

    if (station && station !== 'All') {
      params.push(station);
      conditions.push(`k.station = $${params.length}`);
    }

    const { rows: tickets } = await query(
      `SELECT
         k.*,
         o.order_number,
         o.order_type,
         o.customer_name,
         o.guest_count,
         o.notes AS order_notes,
         t.table_code,
         t.display_name AS table_name,
         t.section AS table_section,
         u.full_name AS fired_by_name
       FROM kot_tickets k
       JOIN orders o ON o.id = k.order_id
       LEFT JOIN dining_tables t ON t.id = o.table_id
       LEFT JOIN users u ON u.id = k.fired_by
       WHERE ${conditions.join(' AND ')}
       ORDER BY
         CASE WHEN k.priority = 'rush' THEN 0 ELSE 1 END,
         k.created_at ASC`,
      params
    );

    const kotIds = tickets.map((t) => t.id);
    let items = [];
    if (kotIds.length) {
      const itemsRes = await query(
        `SELECT * FROM order_items
         WHERE kot_id = ANY($1::bigint[]) AND status <> 'voided'
         ORDER BY id ASC`,
        [kotIds]
      );
      items = itemsRes.rows;
    }

    const itemsByKot = new Map();
    for (const item of items) {
      const key = String(item.kot_id);
      if (!itemsByKot.has(key)) itemsByKot.set(key, []);
      itemsByKot.get(key).push(item);
    }

    const enriched = tickets.map((t) => ({
      ...t,
      items: itemsByKot.get(String(t.id)) || [],
    }));

    const statsRes = await query(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'queued')::int AS queued,
         COUNT(*) FILTER (WHERE status = 'preparing')::int AS preparing,
         COUNT(*) FILTER (WHERE status = 'ready')::int AS ready,
         COUNT(*) FILTER (WHERE status = 'served' AND created_at >= CURRENT_DATE)::int AS served_today,
         ROUND(AVG(EXTRACT(EPOCH FROM (ready_at - created_at)) / 60.0)
           FILTER (WHERE ready_at IS NOT NULL AND created_at >= CURRENT_DATE), 1) AS avg_prep_minutes
       FROM kot_tickets`
    );

    res.json({ tickets: enriched, stats: statsRes.rows[0] });
  })
);

// PATCH /api/kitchen/tickets/:id/status — Bump KOT status
router.patch(
  '/tickets/:id/status',
  requireRole('admin', 'kitchen', 'waiter'),
  asyncHandler(async (req, res) => {
    const kotId = toPositiveInt(req.params.id, 'KOT id');
    requireFields(req.body, ['status']);
    const nextStatus = String(req.body.status).trim();

    if (!['queued', 'preparing', 'ready', 'served'].includes(nextStatus)) {
      throw new HttpError(400, 'Invalid KOT status.');
    }

    const updated = await withTransaction(async (client) => {
      const resKot = await client.query('SELECT * FROM kot_tickets WHERE id = $1 FOR UPDATE', [kotId]);
      if (!resKot.rows.length) throw new HttpError(404, 'KOT ticket not found.');
      const kot = resKot.rows[0];
      if (kot.status === 'cancelled') throw new HttpError(400, 'Cannot update a cancelled KOT.');

      const { rows } = await client.query(
        `UPDATE kot_tickets
         SET status = $1,
             started_at = CASE WHEN $1 = 'preparing' AND started_at IS NULL THEN now() ELSE started_at END,
             ready_at   = CASE WHEN $1 = 'ready' AND ready_at IS NULL THEN now() ELSE ready_at END,
             served_at  = CASE WHEN $1 = 'served' AND served_at IS NULL THEN now() ELSE served_at END
         WHERE id = $2
         RETURNING *`,
        [nextStatus, kotId]
      );

      await client.query(
        `UPDATE order_items
         SET status = $1
         WHERE kot_id = $2 AND status <> 'voided'`,
        [nextStatus, kotId]
      );

      // Keep parent order status synchronized with active KOT states
      const orderKots = await client.query(
        `SELECT status FROM kot_tickets WHERE order_id = $1 AND status <> 'cancelled'`,
        [kot.order_id]
      );
      const statuses = orderKots.rows.map((r) => r.status);
      let derivedOrderStatus = null;
      if (statuses.length && statuses.every((s) => s === 'served')) {
        derivedOrderStatus = 'served';
      } else if (statuses.length && statuses.every((s) => s === 'ready' || s === 'served')) {
        derivedOrderStatus = 'ready';
      } else if (statuses.some((s) => s === 'preparing' || s === 'ready')) {
        derivedOrderStatus = 'preparing';
      }

      if (derivedOrderStatus) {
        await client.query(
          `UPDATE orders
           SET status = $1
           WHERE id = $2 AND status IN ('open', 'sent', 'preparing', 'ready')`,
          [derivedOrderStatus, kot.order_id]
        );
      }

      await logAudit(client, {
        userId: req.user.id,
        action: 'KOT_STATUS_CHANGE',
        entityType: 'kot_ticket',
        entityId: kotId,
        details: { kot_number: kot.kot_number, from: kot.status, to: nextStatus },
      });

      return rows[0];
    });

    res.json({ ticket: updated });
  })
);

// PATCH /api/kitchen/items/:id/status — Toggle individual item prep state
router.patch(
  '/items/:id/status',
  requireRole('admin', 'kitchen'),
  asyncHandler(async (req, res) => {
    const itemId = toPositiveInt(req.params.id, 'order item id');
    requireFields(req.body, ['status']);
    const nextStatus = String(req.body.status).trim();
    if (!['queued', 'preparing', 'ready', 'served'].includes(nextStatus)) {
      throw new HttpError(400, 'Invalid item status.');
    }

    const result = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `UPDATE order_items SET status = $1 WHERE id = $2 AND status <> 'voided' RETURNING *`,
        [nextStatus, itemId]
      );
      if (!rows.length) throw new HttpError(404, 'Order item not found or voided.');
      const item = rows[0];

      // Auto-advance KOT ticket if all items are ready
      if (item.kot_id) {
        const siblings = await client.query(
          `SELECT status FROM order_items WHERE kot_id = $1 AND status <> 'voided'`,
          [item.kot_id]
        );
        const statuses = siblings.rows.map((s) => s.status);
        if (statuses.every((s) => s === 'ready' || s === 'served')) {
          await client.query(
            `UPDATE kot_tickets SET status = 'ready', ready_at = COALESCE(ready_at, now())
             WHERE id = $1 AND status IN ('queued', 'preparing')`,
            [item.kot_id]
          );
        } else if (statuses.some((s) => s === 'preparing' || s === 'ready')) {
          await client.query(
            `UPDATE kot_tickets SET status = 'preparing', started_at = COALESCE(started_at, now())
             WHERE id = $1 AND status = 'queued'`,
            [item.kot_id]
          );
        }
      }

      return item;
    });

    res.json({ item: result });
  })
);

module.exports = router;
