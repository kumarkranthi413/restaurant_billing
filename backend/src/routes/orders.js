const express = require('express');
const { query, withTransaction, logAudit } = require('../db/pool');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { asyncHandler, HttpError } = require('../middleware/errorHandler');
const { syncOrderTotals } = require('../utils/billing');
const { requireFields, toPositiveInt, toNonNegativeNumber } = require('../utils/validation');

const router = express.Router();
router.use(authenticateToken);

async function fetchOrderDetail(orderId, executor = { query }) {
  const orderRes = await executor.query(
    `SELECT
       o.*,
       t.table_code,
       t.display_name AS table_name,
       t.section AS table_section,
       u.full_name AS waiter_name,
       inv.id AS invoice_id,
       inv.invoice_number,
       inv.status AS invoice_status,
       inv.paid_amount
     FROM orders o
     LEFT JOIN dining_tables t ON t.id = o.table_id
     LEFT JOIN users u ON u.id = o.created_by
     LEFT JOIN invoices inv ON inv.order_id = o.id
     WHERE o.id = $1`,
    [orderId]
  );

  if (!orderRes.rows.length) return null;

  const itemsRes = await executor.query(
    `SELECT oi.*, k.kot_number, k.status AS kot_status
     FROM order_items oi
     LEFT JOIN kot_tickets k ON k.id = oi.kot_id
     WHERE oi.order_id = $1
     ORDER BY oi.created_at ASC, oi.id ASC`,
    [orderId]
  );

  const kotRes = await executor.query(
    `SELECT * FROM kot_tickets WHERE order_id = $1 ORDER BY created_at DESC`,
    [orderId]
  );

  return {
    ...orderRes.rows[0],
    items: itemsRes.rows,
    kot_tickets: kotRes.rows,
  };
}

// GET /api/orders — List orders with filters
router.get(
  '/',
  requireRole('admin', 'waiter', 'cashier', 'kitchen'),
  asyncHandler(async (req, res) => {
    const { status, order_type, table_id, active_only, limit = 50 } = req.query;
    const conditions = [];
    const params = [];

    if (active_only === 'true') {
      conditions.push(`o.status IN ('open', 'sent', 'preparing', 'ready', 'served', 'billed')`);
    } else if (status) {
      params.push(status);
      conditions.push(`o.status = $${params.length}`);
    }

    if (order_type && ['dine_in', 'takeaway', 'delivery'].includes(order_type)) {
      params.push(order_type);
      conditions.push(`o.order_type = $${params.length}`);
    }

    if (table_id) {
      params.push(toPositiveInt(table_id, 'table_id'));
      conditions.push(`o.table_id = $${params.length}`);
    }

    const rowLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    params.push(rowLimit);

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await query(
      `SELECT
         o.*,
         t.table_code,
         t.display_name AS table_name,
         t.section AS table_section,
         u.full_name AS waiter_name,
         inv.invoice_number,
         inv.status AS invoice_status,
         COALESCE(stats.item_count, 0)::int AS item_count,
         COALESCE(stats.pending_kot_count, 0)::int AS pending_kot_count
       FROM orders o
       LEFT JOIN dining_tables t ON t.id = o.table_id
       LEFT JOIN users u ON u.id = o.created_by
       LEFT JOIN invoices inv ON inv.order_id = o.id
       LEFT JOIN LATERAL (
         SELECT
           SUM(quantity) FILTER (WHERE status <> 'voided') AS item_count,
           COUNT(*) FILTER (WHERE status = 'pending') AS pending_kot_count
         FROM order_items oi
         WHERE oi.order_id = o.id
       ) stats ON true
       ${whereClause}
       ORDER BY o.created_at DESC
       LIMIT $${params.length}`,
      params
    );

    res.json({ orders: rows });
  })
);

// GET /api/orders/:id
router.get(
  '/:id',
  requireRole('admin', 'waiter', 'cashier', 'kitchen'),
  asyncHandler(async (req, res) => {
    const id = toPositiveInt(req.params.id, 'order id');
    const order = await fetchOrderDetail(id);
    if (!order) throw new HttpError(404, 'Order not found.');
    res.json({ order });
  })
);

// POST /api/orders — Create new order (optionally with initial items & immediate KOT fire)
router.post(
  '/',
  requireRole('admin', 'waiter', 'cashier'),
  asyncHandler(async (req, res) => {
    const {
      order_type = 'dine_in',
      table_id = null,
      customer_name = null,
      customer_phone = null,
      guest_count = 1,
      notes = null,
      items = [],
      fire_kot = false,
    } = req.body;

    if (!['dine_in', 'takeaway', 'delivery'].includes(order_type)) {
      throw new HttpError(400, 'Invalid order_type.');
    }

    const order = await withTransaction(async (client) => {
      let resolvedTableId = null;
      if (order_type === 'dine_in') {
        if (!table_id) {
          throw new HttpError(400, 'A dining table is required for dine-in orders.');
        }
        resolvedTableId = toPositiveInt(table_id, 'table_id');
        const tableRes = await client.query(
          'SELECT id, status, active_order_id FROM dining_tables WHERE id = $1 FOR UPDATE',
          [resolvedTableId]
        );
        if (!tableRes.rows.length) throw new HttpError(404, 'Dining table not found.');
        if (tableRes.rows[0].active_order_id) {
          throw new HttpError(409, 'This table already has an active order. Add items to the existing order instead.');
        }
        if (tableRes.rows[0].status === 'maintenance') {
          throw new HttpError(409, 'This table is currently under maintenance.');
        }
      }

      const seqRes = await client.query("SELECT nextval('order_number_seq') AS seq");
      const orderNumber = `ORD-${seqRes.rows[0].seq}`;

      const insertRes = await client.query(
        `INSERT INTO orders
           (order_number, order_type, table_id, customer_name, customer_phone, guest_count, notes, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [
          orderNumber,
          order_type,
          resolvedTableId,
          customer_name ? String(customer_name).trim() : null,
          customer_phone ? String(customer_phone).trim() : null,
          toPositiveInt(guest_count || 1, 'guest_count'),
          notes ? String(notes).trim() : null,
          req.user.id,
        ]
      );
      const orderId = insertRes.rows[0].id;

      if (resolvedTableId) {
        await client.query(
          `UPDATE dining_tables SET status = 'occupied', active_order_id = $1 WHERE id = $2`,
          [orderId, resolvedTableId]
        );
      }

      if (Array.isArray(items) && items.length > 0) {
        await insertOrderItems(client, orderId, items);
      }

      if (fire_kot && Array.isArray(items) && items.length > 0) {
        await createKotForPendingItems(client, orderId, req.user.id, 'normal', notes);
      }

      await syncOrderTotals(client, orderId);

      await logAudit(client, {
        userId: req.user.id,
        action: 'CREATE_ORDER',
        entityType: 'order',
        entityId: orderId,
        details: { order_number: orderNumber, order_type, table_id: resolvedTableId },
      });

      return fetchOrderDetail(orderId, client);
    });

    res.status(201).json({ order });
  })
);

async function insertOrderItems(client, orderId, items) {
  const menuIds = [...new Set(items.map((i) => toPositiveInt(i.menu_item_id, 'menu_item_id')))];
  const menuRes = await client.query(
    'SELECT id, name, price, station, is_veg, is_available FROM menu_items WHERE id = ANY($1::bigint[])',
    [menuIds]
  );
  const menuMap = new Map(menuRes.rows.map((m) => [String(m.id), m]));

  for (const raw of items) {
    const menuId = String(toPositiveInt(raw.menu_item_id, 'menu_item_id'));
    const menuItem = menuMap.get(menuId);
    if (!menuItem) throw new HttpError(404, `Menu item #${menuId} not found.`);
    if (!menuItem.is_available) {
      throw new HttpError(400, `"${menuItem.name}" is currently unavailable (86'd).`);
    }
    const qty = toPositiveInt(raw.quantity || 1, 'quantity');
    const unitPrice = Number(menuItem.price);
    const lineTotal = Math.round((unitPrice * qty + Number.EPSILON) * 100) / 100;

    await client.query(
      `INSERT INTO order_items
         (order_id, menu_item_id, item_name, station, is_veg, unit_price, quantity, line_total, notes, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending')`,
      [
        orderId,
        menuItem.id,
        menuItem.name,
        menuItem.station,
        menuItem.is_veg,
        unitPrice,
        qty,
        lineTotal,
        raw.notes ? String(raw.notes).trim() : null,
      ]
    );
  }
}

async function createKotForPendingItems(client, orderId, userId, priority = 'normal', notes = null) {
  const pendingRes = await client.query(
    `SELECT id, station FROM order_items
     WHERE order_id = $1 AND status = 'pending'
     ORDER BY id ASC
     FOR UPDATE`,
    [orderId]
  );

  if (!pendingRes.rows.length) {
    return [];
  }

  // Group pending items by kitchen station so each station gets its own KOT
  const byStation = new Map();
  for (const row of pendingRes.rows) {
    if (!byStation.has(row.station)) byStation.set(row.station, []);
    byStation.get(row.station).push(row.id);
  }

  const createdKots = [];
  for (const [station, itemIds] of byStation.entries()) {
    const seqRes = await client.query("SELECT nextval('kot_number_seq') AS seq");
    const kotNumber = `KOT-${seqRes.rows[0].seq}`;

    const kotRes = await client.query(
      `INSERT INTO kot_tickets (kot_number, order_id, station, status, priority, notes, fired_by)
       VALUES ($1, $2, $3, 'queued', $4, $5, $6)
       RETURNING *`,
      [kotNumber, orderId, station, priority === 'rush' ? 'rush' : 'normal', notes || null, userId]
    );

    await client.query(
      `UPDATE order_items
       SET kot_id = $1, status = 'queued'
       WHERE id = ANY($2::bigint[])`,
      [kotRes.rows[0].id, itemIds]
    );
    createdKots.push(kotRes.rows[0]);
  }

  await client.query(
    `UPDATE orders
     SET status = CASE WHEN status = 'open' THEN 'sent' ELSE status END
     WHERE id = $1`,
    [orderId]
  );

  return createdKots;
}

// PATCH /api/orders/:id — Update order details (guest count, customer info, order notes)
router.patch(
  '/:id',
  requireRole('admin', 'waiter', 'cashier'),
  asyncHandler(async (req, res) => {
    const orderId = toPositiveInt(req.params.id, 'order id');
    const { guest_count, customer_name, customer_phone, notes } = req.body;

    if (
      guest_count === undefined &&
      customer_name === undefined &&
      customer_phone === undefined &&
      notes === undefined
    ) {
      throw new HttpError(400, 'Provide at least one field to update.');
    }

    const order = await withTransaction(async (client) => {
      const check = await client.query('SELECT status FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
      if (!check.rows.length) throw new HttpError(404, 'Order not found.');
      if (['paid', 'cancelled'].includes(check.rows[0].status)) {
        throw new HttpError(400, 'Cannot update a paid or cancelled order.');
      }

      const resolvedGuests = guest_count !== undefined ? toPositiveInt(guest_count, 'guest_count') : null;
      if (resolvedGuests !== null && resolvedGuests > 100) {
        throw new HttpError(400, 'Guest count cannot exceed 100.');
      }

      const updates = [];
      const params = [];

      if (resolvedGuests !== null) {
        params.push(resolvedGuests);
        updates.push(`guest_count = $${params.length}`);
      }
      if (customer_name !== undefined) {
        params.push(customer_name && String(customer_name).trim() ? String(customer_name).trim() : null);
        updates.push(`customer_name = $${params.length}`);
      }
      if (customer_phone !== undefined) {
        params.push(customer_phone && String(customer_phone).trim() ? String(customer_phone).trim() : null);
        updates.push(`customer_phone = $${params.length}`);
      }
      if (notes !== undefined) {
        params.push(notes && String(notes).trim() ? String(notes).trim() : null);
        updates.push(`notes = $${params.length}`);
      }

      params.push(orderId);
      await client.query(`UPDATE orders SET ${updates.join(', ')} WHERE id = $${params.length}`, params);

      await logAudit(client, {
        userId: req.user.id,
        action: 'UPDATE_ORDER_DETAILS',
        entityType: 'order',
        entityId: orderId,
        details: { guest_count, customer_name, customer_phone, notes },
      });

      return fetchOrderDetail(orderId, client);
    });

    res.json({ order });
  })
);

// POST /api/orders/:id/items — Add items to an open order
router.post(
  '/:id/items',
  requireRole('admin', 'waiter', 'cashier'),
  asyncHandler(async (req, res) => {
    const orderId = toPositiveInt(req.params.id, 'order id');
    const { items } = req.body;
    if (!Array.isArray(items) || !items.length) {
      throw new HttpError(400, 'Please provide at least one item.');
    }

    const order = await withTransaction(async (client) => {
      const check = await client.query('SELECT status FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
      if (!check.rows.length) throw new HttpError(404, 'Order not found.');
      if (['paid', 'cancelled'].includes(check.rows[0].status)) {
        throw new HttpError(400, 'Cannot modify a paid or cancelled order.');
      }

      await insertOrderItems(client, orderId, items);
      await syncOrderTotals(client, orderId);
      return fetchOrderDetail(orderId, client);
    });

    res.json({ order });
  })
);

// PATCH /api/orders/:id/items/:itemId — Update quantity/notes (only pending items) or void
router.patch(
  '/:id/items/:itemId',
  requireRole('admin', 'waiter', 'cashier'),
  asyncHandler(async (req, res) => {
    const orderId = toPositiveInt(req.params.id, 'order id');
    const itemId = toPositiveInt(req.params.itemId, 'item id');
    const { quantity, notes, void_item, void_reason } = req.body;

    const order = await withTransaction(async (client) => {
      const orderCheck = await client.query('SELECT status FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
      if (!orderCheck.rows.length) throw new HttpError(404, 'Order not found.');
      if (['paid', 'cancelled'].includes(orderCheck.rows[0].status)) {
        throw new HttpError(400, 'Cannot edit items on a closed order.');
      }

      const itemRes = await client.query(
        'SELECT * FROM order_items WHERE id = $1 AND order_id = $2 FOR UPDATE',
        [itemId, orderId]
      );
      if (!itemRes.rows.length) throw new HttpError(404, 'Order item not found.');
      const item = itemRes.rows[0];

      if (void_item) {
        if (item.status !== 'pending' && !['admin', 'cashier'].includes(req.user.role)) {
          throw new HttpError(403, 'Only a Cashier or Admin can void items already sent to the kitchen.');
        }
        await client.query(
          `UPDATE order_items SET status = 'voided', void_reason = $1 WHERE id = $2`,
          [void_reason ? String(void_reason).trim() : 'Voided by staff', itemId]
        );
        await logAudit(client, {
          userId: req.user.id,
          action: 'VOID_ORDER_ITEM',
          entityType: 'order_item',
          entityId: itemId,
          details: { order_id: orderId, item_name: item.item_name, reason: void_reason },
        });
      } else {
        const newQty = quantity !== undefined ? toPositiveInt(quantity, 'quantity') : item.quantity;
        const lineTotal = Math.round((Number(item.unit_price) * newQty + Number.EPSILON) * 100) / 100;
        const hasNotes = notes !== undefined;
        const cleanNotes = hasNotes && notes !== null && String(notes).trim() ? String(notes).trim() : null;
        await client.query(
          `UPDATE order_items
           SET quantity = $1,
               line_total = $2,
               notes = CASE WHEN $3::boolean THEN $4 ELSE notes END
           WHERE id = $5`,
          [newQty, lineTotal, hasNotes, cleanNotes, itemId]
        );
      }

      await syncOrderTotals(client, orderId);
      return fetchOrderDetail(orderId, client);
    });

    res.json({ order });
  })
);

// DELETE /api/orders/:id/items/:itemId — Remove unsent pending item
router.delete(
  '/:id/items/:itemId',
  requireRole('admin', 'waiter', 'cashier'),
  asyncHandler(async (req, res) => {
    const orderId = toPositiveInt(req.params.id, 'order id');
    const itemId = toPositiveInt(req.params.itemId, 'item id');

    const order = await withTransaction(async (client) => {
      const itemRes = await client.query(
        'SELECT status FROM order_items WHERE id = $1 AND order_id = $2 FOR UPDATE',
        [itemId, orderId]
      );
      if (!itemRes.rows.length) throw new HttpError(404, 'Order item not found.');
      if (itemRes.rows[0].status !== 'pending') {
        throw new HttpError(400, 'Sent items cannot be deleted; void them instead.');
      }

      await client.query('DELETE FROM order_items WHERE id = $1', [itemId]);
      await syncOrderTotals(client, orderId);
      return fetchOrderDetail(orderId, client);
    });

    res.json({ order });
  })
);

// POST /api/orders/:id/kot — Fire KOT to kitchen for all pending items
router.post(
  '/:id/kot',
  requireRole('admin', 'waiter', 'cashier'),
  asyncHandler(async (req, res) => {
    const orderId = toPositiveInt(req.params.id, 'order id');
    const { priority = 'normal', notes = null } = req.body;

    const result = await withTransaction(async (client) => {
      const orderCheck = await client.query('SELECT status FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
      if (!orderCheck.rows.length) throw new HttpError(404, 'Order not found.');
      if (['paid', 'cancelled'].includes(orderCheck.rows[0].status)) {
        throw new HttpError(400, 'Cannot fire KOT for a closed order.');
      }

      const kots = await createKotForPendingItems(client, orderId, req.user.id, priority, notes);
      if (!kots.length) {
        throw new HttpError(400, 'No new unsent items to send to the kitchen.');
      }

      await logAudit(client, {
        userId: req.user.id,
        action: 'FIRE_KOT',
        entityType: 'order',
        entityId: orderId,
        details: { kot_numbers: kots.map((k) => k.kot_number), priority },
      });

      const order = await fetchOrderDetail(orderId, client);
      return { order, kots };
    });

    res.status(201).json(result);
  })
);

// PATCH /api/orders/:id/discount — Cashier/Admin applies discount
router.patch(
  '/:id/discount',
  requireRole('admin', 'cashier'),
  asyncHandler(async (req, res) => {
    const orderId = toPositiveInt(req.params.id, 'order id');
    const { discount_type, discount_value } = req.body;

    if (discount_type !== null && discount_type !== '' && !['percent', 'fixed'].includes(discount_type)) {
      throw new HttpError(400, 'discount_type must be "percent", "fixed", or null.');
    }

    const val = discount_type ? toNonNegativeNumber(discount_value, 'discount_value') : 0;
    if (discount_type === 'percent' && val > 100) {
      throw new HttpError(400, 'Percentage discount cannot exceed 100%.');
    }

    const order = await withTransaction(async (client) => {
      const check = await client.query('SELECT status FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
      if (!check.rows.length) throw new HttpError(404, 'Order not found.');
      if (['paid', 'cancelled'].includes(check.rows[0].status)) {
        throw new HttpError(400, 'Cannot modify discount on a closed order.');
      }

      await client.query(
        'UPDATE orders SET discount_type = $1, discount_value = $2 WHERE id = $3',
        [discount_type || null, val, orderId]
      );
      await syncOrderTotals(client, orderId);

      await logAudit(client, {
        userId: req.user.id,
        action: 'APPLY_DISCOUNT',
        entityType: 'order',
        entityId: orderId,
        details: { discount_type: discount_type || null, discount_value: val },
      });

      return fetchOrderDetail(orderId, client);
    });

    res.json({ order });
  })
);

// PATCH /api/orders/:id/status — Update order status (e.g., served, cancelled)
router.patch(
  '/:id/status',
  requireRole('admin', 'waiter', 'cashier'),
  asyncHandler(async (req, res) => {
    const orderId = toPositiveInt(req.params.id, 'order id');
    requireFields(req.body, ['status']);
    const nextStatus = String(req.body.status).trim();

    if (!['served', 'cancelled'].includes(nextStatus)) {
      throw new HttpError(400, 'Status transition must be "served" or "cancelled".');
    }
    if (nextStatus === 'cancelled' && !['admin', 'cashier'].includes(req.user.role)) {
      throw new HttpError(403, 'Only a Cashier or Admin can cancel orders.');
    }

    const order = await withTransaction(async (client) => {
      const check = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
      if (!check.rows.length) throw new HttpError(404, 'Order not found.');
      const current = check.rows[0];
      if (['paid', 'cancelled'].includes(current.status)) {
        throw new HttpError(400, `Order is already ${current.status}.`);
      }

      await client.query(
        `UPDATE orders
         SET status = $1,
             closed_at = CASE WHEN $1 = 'cancelled' THEN now() ELSE closed_at END
         WHERE id = $2`,
        [nextStatus, orderId]
      );

      if (nextStatus === 'served') {
        await client.query(
          `UPDATE order_items SET status = 'served' WHERE order_id = $1 AND status IN ('ready', 'preparing', 'queued')`,
          [orderId]
        );
        await client.query(
          `UPDATE kot_tickets SET status = 'served', served_at = now() WHERE order_id = $1 AND status <> 'cancelled'`,
          [orderId]
        );
      }

      if (nextStatus === 'cancelled') {
        await client.query(
          `UPDATE kot_tickets SET status = 'cancelled' WHERE order_id = $1 AND status NOT IN ('served')`,
          [orderId]
        );
        if (current.table_id) {
          await client.query(
            `UPDATE dining_tables SET status = 'available', active_order_id = NULL WHERE id = $1`,
            [current.table_id]
          );
        }
      }

      await logAudit(client, {
        userId: req.user.id,
        action: `ORDER_${nextStatus.toUpperCase()}`,
        entityType: 'order',
        entityId: orderId,
        details: { order_number: current.order_number },
      });

      return fetchOrderDetail(orderId, client);
    });

    res.json({ order });
  })
);

// POST /api/orders/:id/transfer-table
router.post(
  '/:id/transfer-table',
  requireRole('admin', 'waiter', 'cashier'),
  asyncHandler(async (req, res) => {
    const orderId = toPositiveInt(req.params.id, 'order id');
    const targetTableId = toPositiveInt(req.body.target_table_id, 'target_table_id');

    const order = await withTransaction(async (client) => {
      const orderRes = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
      if (!orderRes.rows.length) throw new HttpError(404, 'Order not found.');
      const current = orderRes.rows[0];
      if (!current.table_id) throw new HttpError(400, 'Only dine-in orders can be transferred.');
      if (Number(current.table_id) === targetTableId) {
        return fetchOrderDetail(orderId, client);
      }

      // Consistent lock ordering by table id to prevent deadlocks
      const ids = [Number(current.table_id), targetTableId].sort((a, b) => a - b);
      const lockedTables = await client.query(
        'SELECT * FROM dining_tables WHERE id = ANY($1::bigint[]) ORDER BY id FOR UPDATE',
        [ids]
      );
      const target = lockedTables.rows.find((t) => Number(t.id) === targetTableId);
      if (!target) throw new HttpError(404, 'Target table not found.');
      if (target.active_order_id) throw new HttpError(409, 'Target table already has an active order.');

      await client.query(
        `UPDATE dining_tables SET status = 'available', active_order_id = NULL WHERE id = $1`,
        [current.table_id]
      );
      await client.query(
        `UPDATE dining_tables SET status = 'occupied', active_order_id = $1 WHERE id = $2`,
        [orderId, targetTableId]
      );
      await client.query('UPDATE orders SET table_id = $1 WHERE id = $2', [targetTableId, orderId]);

      return fetchOrderDetail(orderId, client);
    });

    res.json({ order });
  })
);

module.exports = router;
