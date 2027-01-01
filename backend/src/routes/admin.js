const express = require('express');
const bcrypt = require('bcryptjs');
const { query, withTransaction, logAudit } = require('../db/pool');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { asyncHandler, HttpError } = require('../middleware/errorHandler');
const { requireFields, toPositiveInt, toNonNegativeNumber, isValidEmail } = require('../utils/validation');

const router = express.Router();
router.use(authenticateToken);

// =============================================================================
// 1. OVERVIEW DASHBOARD KPIs (Admin)
// =============================================================================
router.get(
  '/dashboard',
  requireRole('admin'),
  asyncHandler(async (_req, res) => {
    const [
      todaySalesRes,
      activeOrdersRes,
      tableSummaryRes,
      lowStockRes,
      maintSummaryRes,
      dailyRevenueRes,
      topItemsRes,
      paymentBreakdownRes,
    ] = await Promise.all([
      query(`
        SELECT
          COUNT(*)::int AS paid_invoices,
          COALESCE(SUM(grand_total), 0)::numeric(12,2) AS revenue,
          COALESCE(SUM(tax_amount), 0)::numeric(12,2) AS tax_collected,
          COALESCE(SUM(discount_amount), 0)::numeric(12,2) AS discounts_given,
          COALESCE(AVG(grand_total), 0)::numeric(12,2) AS avg_bill
        FROM invoices
        WHERE status = 'paid' AND paid_at >= CURRENT_DATE
      `),
      query(`
        SELECT COUNT(*)::int AS active_orders,
               COALESCE(SUM(total_amount), 0)::numeric(12,2) AS open_value
        FROM orders
        WHERE status IN ('open', 'sent', 'preparing', 'ready', 'served', 'billed')
      `),
      query(`
        SELECT status, COUNT(*)::int AS count
        FROM dining_tables
        GROUP BY status
      `),
      query(`
        SELECT id, sku, name, category, unit, current_stock, reorder_level
        FROM inventory_items
        WHERE is_active = true AND current_stock <= reorder_level
        ORDER BY (current_stock - reorder_level) ASC
        LIMIT 8
      `),
      query(`
        SELECT
          COUNT(*) FILTER (WHERE status = 'open')::int AS open_tickets,
          COUNT(*) FILTER (WHERE status = 'in_progress')::int AS in_progress_tickets,
          COUNT(*) FILTER (WHERE priority IN ('high', 'critical') AND status IN ('open', 'in_progress', 'on_hold'))::int AS urgent_tickets,
          COALESCE(SUM(actual_cost) FILTER (WHERE resolved_at >= date_trunc('month', now())), 0)::numeric(12,2) AS month_cost
        FROM maintenance_tickets
      `),
      query(`
        SELECT
          d::date AS day,
          COALESCE(SUM(inv.grand_total), 0)::numeric(12,2) AS revenue,
          COUNT(inv.id)::int AS invoices
        FROM generate_series(CURRENT_DATE - interval '6 days', CURRENT_DATE, interval '1 day') AS d
        LEFT JOIN invoices inv
          ON inv.status = 'paid'
         AND inv.paid_at >= d::date
         AND inv.paid_at < (d::date + interval '1 day')
        GROUP BY d::date
        ORDER BY d::date ASC
      `),
      query(`
        SELECT
          oi.item_name,
          SUM(oi.quantity)::int AS qty_sold,
          SUM(oi.line_total)::numeric(12,2) AS revenue
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        WHERE oi.status <> 'voided'
          AND o.status = 'paid'
          AND o.closed_at >= CURRENT_DATE - interval '30 days'
        GROUP BY oi.item_name
        ORDER BY revenue DESC
        LIMIT 6
      `),
      query(`
        SELECT
          p.method,
          COUNT(*)::int AS count,
          SUM(p.amount)::numeric(12,2) AS total
        FROM payments p
        WHERE p.paid_at >= CURRENT_DATE - interval '30 days'
        GROUP BY p.method
        ORDER BY total DESC
      `),
    ]);

    res.json({
      today: todaySalesRes.rows[0],
      active_orders: activeOrdersRes.rows[0],
      tables: tableSummaryRes.rows,
      low_stock_items: lowStockRes.rows,
      maintenance: maintSummaryRes.rows[0],
      daily_revenue: dailyRevenueRes.rows,
      top_items: topItemsRes.rows,
      payment_breakdown: paymentBreakdownRes.rows,
    });
  })
);

// =============================================================================
// 2. REPORTS (Admin)
// =============================================================================
router.get(
  '/reports/sales',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const fromDate = req.query.from_date || new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
    const toDate = req.query.to_date || new Date().toISOString().slice(0, 10);

    const [summaryRes, dailyRes, paymentRes, categoryRes, maintCostRes] = await Promise.all([
      query(
        `SELECT
           COUNT(*)::int AS total_invoices,
           COALESCE(SUM(subtotal), 0)::numeric(12,2) AS gross_sales,
           COALESCE(SUM(discount_amount), 0)::numeric(12,2) AS total_discounts,
           COALESCE(SUM(service_charge), 0)::numeric(12,2) AS total_service_charge,
           COALESCE(SUM(cgst_amount), 0)::numeric(12,2) AS total_cgst,
           COALESCE(SUM(sgst_amount), 0)::numeric(12,2) AS total_sgst,
           COALESCE(SUM(tax_amount), 0)::numeric(12,2) AS total_tax,
           COALESCE(SUM(grand_total), 0)::numeric(12,2) AS net_revenue,
           COALESCE(AVG(grand_total), 0)::numeric(12,2) AS avg_bill
         FROM invoices
         WHERE status = 'paid'
           AND paid_at >= $1::date
           AND paid_at < ($2::date + interval '1 day')`,
        [fromDate, toDate]
      ),
      query(
        `SELECT
           inv.paid_at::date AS day,
           COUNT(*)::int AS invoice_count,
           SUM(inv.subtotal)::numeric(12,2) AS gross_sales,
           SUM(inv.discount_amount)::numeric(12,2) AS discounts,
           SUM(inv.tax_amount)::numeric(12,2) AS tax_amount,
           SUM(inv.grand_total)::numeric(12,2) AS net_revenue
         FROM invoices inv
         WHERE inv.status = 'paid'
           AND inv.paid_at >= $1::date
           AND inv.paid_at < ($2::date + interval '1 day')
         GROUP BY inv.paid_at::date
         ORDER BY day DESC`,
        [fromDate, toDate]
      ),
      query(
        `SELECT p.method, COUNT(*)::int AS count, SUM(p.amount)::numeric(12,2) AS amount
         FROM payments p
         WHERE p.paid_at >= $1::date AND p.paid_at < ($2::date + interval '1 day')
         GROUP BY p.method
         ORDER BY amount DESC`,
        [fromDate, toDate]
      ),
      query(
        `SELECT
           COALESCE(mc.name, 'Other') AS category,
           SUM(oi.quantity)::int AS qty_sold,
           SUM(oi.line_total)::numeric(12,2) AS revenue
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         LEFT JOIN menu_items mi ON mi.id = oi.menu_item_id
         LEFT JOIN menu_categories mc ON mc.id = mi.category_id
         WHERE oi.status <> 'voided'
           AND o.status = 'paid'
           AND o.closed_at >= $1::date
           AND o.closed_at < ($2::date + interval '1 day')
         GROUP BY COALESCE(mc.name, 'Other')
         ORDER BY revenue DESC`,
        [fromDate, toDate]
      ),
      query(
        `SELECT
           COUNT(*)::int AS tickets_closed,
           COALESCE(SUM(actual_cost), 0)::numeric(12,2) AS maintenance_spend
         FROM maintenance_tickets
         WHERE resolved_at >= $1::date AND resolved_at < ($2::date + interval '1 day')`,
        [fromDate, toDate]
      ),
    ]);

    res.json({
      range: { from_date: fromDate, to_date: toDate },
      summary: summaryRes.rows[0],
      daily: dailyRes.rows,
      payments: paymentRes.rows,
      categories: categoryRes.rows,
      maintenance: maintCostRes.rows[0],
    });
  })
);

// =============================================================================
// 3. INVENTORY MANAGEMENT (Admin)
// =============================================================================
router.get(
  '/inventory',
  requireRole('admin', 'kitchen'),
  asyncHandler(async (req, res) => {
    const { category, low_stock_only, search } = req.query;
    const conditions = ['is_active = true'];
    const params = [];

    if (category && category !== 'All') {
      params.push(category);
      conditions.push(`category = $${params.length}`);
    }
    if (low_stock_only === 'true') {
      conditions.push('current_stock <= reorder_level');
    }
    if (search && String(search).trim()) {
      params.push(`%${String(search).trim()}%`);
      conditions.push(`(name ILIKE $${params.length} OR sku ILIKE $${params.length} OR COALESCE(supplier_name, '') ILIKE $${params.length})`);
    }

    const [itemsRes, movementsRes] = await Promise.all([
      query(
        `SELECT *, (current_stock <= reorder_level) AS is_low_stock
         FROM inventory_items
         WHERE ${conditions.join(' AND ')}
         ORDER BY (current_stock <= reorder_level) DESC, name ASC`,
        params
      ),
      query(
        `SELECT m.*, i.name AS item_name, i.unit, u.full_name AS user_name
         FROM inventory_movements m
         JOIN inventory_items i ON i.id = m.inventory_item_id
         LEFT JOIN users u ON u.id = m.created_by
         ORDER BY m.created_at DESC
         LIMIT 40`
      ),
    ]);

    res.json({ items: itemsRes.rows, movements: movementsRes.rows });
  })
);

router.post(
  '/inventory',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    requireFields(req.body, ['sku', 'name', 'unit']);
    const {
      sku,
      name,
      category = 'Pantry',
      unit,
      current_stock = 0,
      reorder_level = 0,
      unit_cost = 0,
      supplier_name = null,
      supplier_contact = null,
    } = req.body;

    const { rows } = await query(
      `INSERT INTO inventory_items
         (sku, name, category, unit, current_stock, reorder_level, unit_cost, supplier_name, supplier_contact, last_restocked_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $5 > 0 THEN now() ELSE NULL END)
       RETURNING *`,
      [
        String(sku).trim().toUpperCase(),
        String(name).trim(),
        String(category).trim(),
        String(unit).trim(),
        toNonNegativeNumber(current_stock, 'current_stock'),
        toNonNegativeNumber(reorder_level, 'reorder_level'),
        toNonNegativeNumber(unit_cost, 'unit_cost'),
        supplier_name ? String(supplier_name).trim() : null,
        supplier_contact ? String(supplier_contact).trim() : null,
      ]
    );

    res.status(201).json({ item: rows[0] });
  })
);

router.patch(
  '/inventory/:id',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const id = toPositiveInt(req.params.id, 'inventory item id');
    const { name, category, unit, reorder_level, unit_cost, supplier_name, supplier_contact, is_active } = req.body;

    const { rows } = await query(
      `UPDATE inventory_items
       SET name = COALESCE($1, name),
           category = COALESCE($2, category),
           unit = COALESCE($3, unit),
           reorder_level = COALESCE($4, reorder_level),
           unit_cost = COALESCE($5, unit_cost),
           supplier_name = COALESCE($6, supplier_name),
           supplier_contact = COALESCE($7, supplier_contact),
           is_active = COALESCE($8, is_active)
       WHERE id = $9
       RETURNING *`,
      [
        name ?? null,
        category ?? null,
        unit ?? null,
        reorder_level !== undefined ? toNonNegativeNumber(reorder_level, 'reorder_level') : null,
        unit_cost !== undefined ? toNonNegativeNumber(unit_cost, 'unit_cost') : null,
        supplier_name !== undefined ? supplier_name : null,
        supplier_contact !== undefined ? supplier_contact : null,
        is_active !== undefined ? Boolean(is_active) : null,
        id,
      ]
    );
    if (!rows.length) throw new HttpError(404, 'Inventory item not found.');
    res.json({ item: rows[0] });
  })
);

router.post(
  '/inventory/:id/adjust',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const id = toPositiveInt(req.params.id, 'inventory item id');
    requireFields(req.body, ['movement_type', 'quantity']);
    const movementType = String(req.body.movement_type).trim();
    if (!['restock', 'usage', 'waste', 'adjustment'].includes(movementType)) {
      throw new HttpError(400, 'Invalid movement_type.');
    }

    const qty = Number(req.body.quantity);
    if (!Number.isFinite(qty) || qty === 0) {
      throw new HttpError(400, 'Quantity must be a non-zero number.');
    }

    const result = await withTransaction(async (client) => {
      const itemRes = await client.query('SELECT * FROM inventory_items WHERE id = $1 FOR UPDATE', [id]);
      if (!itemRes.rows.length) throw new HttpError(404, 'Inventory item not found.');
      const item = itemRes.rows[0];
      const prev = Number(item.current_stock);

      let delta = qty;
      if (movementType === 'restock') delta = Math.abs(qty);
      if (movementType === 'usage' || movementType === 'waste') delta = -Math.abs(qty);

      const next = Math.round((prev + delta) * 1000) / 1000;
      if (next < 0) {
        throw new HttpError(400, `Insufficient stock. Current: ${prev} ${item.unit}, tried to remove ${Math.abs(delta)}.`);
      }

      const updRes = await client.query(
        `UPDATE inventory_items
         SET current_stock = $1,
             last_restocked_at = CASE WHEN $2 = 'restock' THEN now() ELSE last_restocked_at END,
             unit_cost = COALESCE($3, unit_cost)
         WHERE id = $4
         RETURNING *`,
        [next, movementType, req.body.unit_cost !== undefined ? toNonNegativeNumber(req.body.unit_cost, 'unit_cost') : null, id]
      );

      const movRes = await client.query(
        `INSERT INTO inventory_movements
           (inventory_item_id, movement_type, quantity_delta, previous_stock, new_stock, unit_cost, reference_note, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          id,
          movementType,
          delta,
          prev,
          next,
          req.body.unit_cost !== undefined ? Number(req.body.unit_cost) : Number(item.unit_cost),
          req.body.reference_note ? String(req.body.reference_note).trim() : null,
          req.user.id,
        ]
      );

      return { item: updRes.rows[0], movement: movRes.rows[0] };
    });

    res.json(result);
  })
);

// =============================================================================
// 4. EQUIPMENT & MAINTENANCE TRACKING (Admin + Maintenance + ticket submit for staff)
// =============================================================================
const ASSET_CATEGORIES = ['Cooking', 'Refrigeration', 'HVAC', 'Plumbing', 'Electrical', 'POS Hardware', 'Furniture', 'Safety'];
const ASSET_STATUSES = ['operational', 'needs_attention', 'under_maintenance', 'out_of_service'];
const TICKET_STATUSES = ['open', 'in_progress', 'on_hold', 'resolved', 'closed'];
const TICKET_PRIORITIES = ['low', 'medium', 'high', 'critical'];

router.get(
  '/maintenance/overview',
  requireRole('admin', 'maintenance'),
  asyncHandler(async (_req, res) => {
    const [assetsRes, ticketsRes, schedulesRes, staffRes] = await Promise.all([
      query(
        `SELECT a.*,
                COALESCE(t.open_count, 0)::int AS open_ticket_count
         FROM equipment_assets a
         LEFT JOIN LATERAL (
           SELECT COUNT(*) AS open_count
           FROM maintenance_tickets mt
           WHERE mt.asset_id = a.id AND mt.status IN ('open', 'in_progress', 'on_hold')
         ) t ON true
         ORDER BY
           CASE a.status
             WHEN 'out_of_service' THEN 0
             WHEN 'under_maintenance' THEN 1
             WHEN 'needs_attention' THEN 2
             ELSE 3
           END,
           a.name ASC`
      ),
      query(
        `SELECT mt.*,
                a.name AS asset_name,
                a.asset_code,
                dt.table_code,
                rep.full_name AS reported_by_name,
                asg.full_name AS assigned_to_name
         FROM maintenance_tickets mt
         LEFT JOIN equipment_assets a ON a.id = mt.asset_id
         LEFT JOIN dining_tables dt ON dt.id = mt.table_id
         LEFT JOIN users rep ON rep.id = mt.reported_by
         LEFT JOIN users asg ON asg.id = mt.assigned_to
         ORDER BY
           CASE WHEN mt.status IN ('open', 'in_progress', 'on_hold') THEN 0 ELSE 1 END,
           CASE mt.priority
             WHEN 'critical' THEN 0
             WHEN 'high' THEN 1
             WHEN 'medium' THEN 2
             ELSE 3
           END,
           mt.created_at DESC`
      ),
      query(
        `SELECT ms.*,
                a.name AS asset_name,
                a.asset_code,
                a.location,
                u.full_name AS assigned_to_name,
                (ms.next_due_date <= CURRENT_DATE) AS is_overdue
         FROM maintenance_schedules ms
         JOIN equipment_assets a ON a.id = ms.asset_id
         LEFT JOIN users u ON u.id = ms.assigned_to
         WHERE ms.is_active = true
         ORDER BY ms.next_due_date ASC`
      ),
      query(
        `SELECT id, full_name, email, role
         FROM users
         WHERE is_active = true AND role IN ('admin', 'maintenance')
         ORDER BY full_name ASC`
      ),
    ]);

    res.json({
      assets: assetsRes.rows,
      tickets: ticketsRes.rows,
      schedules: schedulesRes.rows,
      assignees: staffRes.rows,
      categories: ASSET_CATEGORIES,
    });
  })
);

// Staff (waiter/cashier/kitchen) can quickly report an issue from POS/KDS
router.post(
  '/maintenance/tickets',
  requireRole('admin', 'maintenance', 'waiter', 'cashier', 'kitchen'),
  asyncHandler(async (req, res) => {
    requireFields(req.body, ['title', 'description']);
    const {
      asset_id = null,
      table_id = null,
      title,
      description,
      ticket_type = 'corrective',
      priority = 'medium',
      location = null,
      assigned_to = null,
      vendor_name = null,
      estimated_cost = 0,
      due_date = null,
    } = req.body;

    if (!TICKET_PRIORITIES.includes(priority)) {
      throw new HttpError(400, 'Invalid priority.');
    }

    const ticket = await withTransaction(async (client) => {
      const seqRes = await client.query("SELECT nextval('ticket_number_seq') AS seq");
      const ticketNumber = `MNT-${seqRes.rows[0].seq}`;

      const insRes = await client.query(
        `INSERT INTO maintenance_tickets
           (ticket_number, asset_id, table_id, title, description, ticket_type, priority, location,
            reported_by, assigned_to, vendor_name, estimated_cost, due_date)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING *`,
        [
          ticketNumber,
          asset_id ? toPositiveInt(asset_id, 'asset_id') : null,
          table_id ? toPositiveInt(table_id, 'table_id') : null,
          String(title).trim(),
          String(description).trim(),
          ['corrective', 'preventive', 'inspection', 'cleaning'].includes(ticket_type) ? ticket_type : 'corrective',
          priority,
          location ? String(location).trim() : null,
          req.user.id,
          assigned_to ? toPositiveInt(assigned_to, 'assigned_to') : null,
          vendor_name ? String(vendor_name).trim() : null,
          toNonNegativeNumber(estimated_cost || 0, 'estimated_cost'),
          due_date || null,
        ]
      );

      if (asset_id && ['high', 'critical'].includes(priority)) {
        await client.query(
          `UPDATE equipment_assets SET status = 'needs_attention'
           WHERE id = $1 AND status = 'operational'`,
          [toPositiveInt(asset_id, 'asset_id')]
        );
      }

      await logAudit(client, {
        userId: req.user.id,
        action: 'CREATE_MAINTENANCE_TICKET',
        entityType: 'maintenance_ticket',
        entityId: insRes.rows[0].id,
        details: { ticket_number: ticketNumber, priority, title },
      });

      return insRes.rows[0];
    });

    res.status(201).json({ ticket });
  })
);

router.patch(
  '/maintenance/tickets/:id',
  requireRole('admin', 'maintenance'),
  asyncHandler(async (req, res) => {
    const id = toPositiveInt(req.params.id, 'ticket id');
    const { status, priority, assigned_to, vendor_name, estimated_cost, actual_cost, resolution_notes, due_date } = req.body;

    if (status && !TICKET_STATUSES.includes(status)) {
      throw new HttpError(400, 'Invalid ticket status.');
    }
    if (priority && !TICKET_PRIORITIES.includes(priority)) {
      throw new HttpError(400, 'Invalid priority.');
    }

    const ticket = await withTransaction(async (client) => {
      const existingRes = await client.query('SELECT * FROM maintenance_tickets WHERE id = $1 FOR UPDATE', [id]);
      if (!existingRes.rows.length) throw new HttpError(404, 'Maintenance ticket not found.');

      const { rows } = await client.query(
        `UPDATE maintenance_tickets
         SET status           = COALESCE($1, status),
             priority         = COALESCE($2, priority),
             assigned_to      = CASE WHEN $3::boolean THEN $4::bigint ELSE assigned_to END,
             vendor_name      = COALESCE($5, vendor_name),
             estimated_cost   = COALESCE($6, estimated_cost),
             actual_cost      = COALESCE($7, actual_cost),
             resolution_notes = COALESCE($8, resolution_notes),
             due_date         = COALESCE($9::date, due_date),
             resolved_at      = CASE WHEN $1 IN ('resolved', 'closed') AND resolved_at IS NULL THEN now() ELSE resolved_at END
         WHERE id = $10
         RETURNING *`,
        [
          status ?? null,
          priority ?? null,
          assigned_to !== undefined,
          assigned_to ? toPositiveInt(assigned_to, 'assigned_to') : null,
          vendor_name !== undefined ? vendor_name : null,
          estimated_cost !== undefined ? toNonNegativeNumber(estimated_cost, 'estimated_cost') : null,
          actual_cost !== undefined ? toNonNegativeNumber(actual_cost, 'actual_cost') : null,
          resolution_notes !== undefined ? resolution_notes : null,
          due_date || null,
          id,
        ]
      );

      // Keep asset health in sync when tickets start or finish
      const updated = rows[0];
      if (updated.asset_id) {
        if (status === 'in_progress') {
          await client.query(`UPDATE equipment_assets SET status = 'under_maintenance' WHERE id = $1`, [updated.asset_id]);
        } else if (status === 'resolved' || status === 'closed') {
          const openCheck = await client.query(
            `SELECT COUNT(*)::int AS cnt FROM maintenance_tickets
             WHERE asset_id = $1 AND status IN ('open', 'in_progress', 'on_hold')`,
            [updated.asset_id]
          );
          if (openCheck.rows[0].cnt === 0) {
            await client.query(
              `UPDATE equipment_assets SET status = 'operational', last_service_date = CURRENT_DATE WHERE id = $1`,
              [updated.asset_id]
            );
          }
        }
      }

      return updated;
    });

    res.json({ ticket });
  })
);

router.post(
  '/maintenance/assets',
  requireRole('admin', 'maintenance'),
  asyncHandler(async (req, res) => {
    requireFields(req.body, ['asset_code', 'name', 'category', 'location']);
    if (!ASSET_CATEGORIES.includes(req.body.category)) {
      throw new HttpError(400, `Invalid category. Allowed: ${ASSET_CATEGORIES.join(', ')}`);
    }

    const { rows } = await query(
      `INSERT INTO equipment_assets
         (asset_code, name, category, location, manufacturer, model_number, serial_number, purchase_date, warranty_expiry, next_service_date, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [
        String(req.body.asset_code).trim().toUpperCase(),
        String(req.body.name).trim(),
        req.body.category,
        String(req.body.location).trim(),
        req.body.manufacturer || null,
        req.body.model_number || null,
        req.body.serial_number || null,
        req.body.purchase_date || null,
        req.body.warranty_expiry || null,
        req.body.next_service_date || null,
        req.body.notes || null,
      ]
    );

    res.status(201).json({ asset: rows[0] });
  })
);

router.patch(
  '/maintenance/assets/:id',
  requireRole('admin', 'maintenance'),
  asyncHandler(async (req, res) => {
    const id = toPositiveInt(req.params.id, 'asset id');
    const { name, location, status, last_service_date, next_service_date, notes } = req.body;
    if (status && !ASSET_STATUSES.includes(status)) {
      throw new HttpError(400, 'Invalid asset status.');
    }

    const { rows } = await query(
      `UPDATE equipment_assets
       SET name = COALESCE($1, name),
           location = COALESCE($2, location),
           status = COALESCE($3, status),
           last_service_date = COALESCE($4::date, last_service_date),
           next_service_date = COALESCE($5::date, next_service_date),
           notes = COALESCE($6, notes)
       WHERE id = $7
       RETURNING *`,
      [name ?? null, location ?? null, status ?? null, last_service_date || null, next_service_date || null, notes !== undefined ? notes : null, id]
    );
    if (!rows.length) throw new HttpError(404, 'Asset not found.');
    res.json({ asset: rows[0] });
  })
);

router.post(
  '/maintenance/schedules',
  requireRole('admin', 'maintenance'),
  asyncHandler(async (req, res) => {
    requireFields(req.body, ['asset_id', 'title', 'frequency_days', 'next_due_date']);
    const { rows } = await query(
      `INSERT INTO maintenance_schedules (asset_id, title, checklist, frequency_days, next_due_date, assigned_to)
       VALUES ($1, $2, $3, $4, $5::date, $6)
       RETURNING *`,
      [
        toPositiveInt(req.body.asset_id, 'asset_id'),
        String(req.body.title).trim(),
        req.body.checklist || null,
        toPositiveInt(req.body.frequency_days, 'frequency_days'),
        req.body.next_due_date,
        req.body.assigned_to ? toPositiveInt(req.body.assigned_to, 'assigned_to') : null,
      ]
    );
    res.status(201).json({ schedule: rows[0] });
  })
);

router.post(
  '/maintenance/schedules/:id/complete',
  requireRole('admin', 'maintenance'),
  asyncHandler(async (req, res) => {
    const id = toPositiveInt(req.params.id, 'schedule id');
    const schedule = await withTransaction(async (client) => {
      const sRes = await client.query('SELECT * FROM maintenance_schedules WHERE id = $1 FOR UPDATE', [id]);
      if (!sRes.rows.length) throw new HttpError(404, 'Schedule not found.');
      const s = sRes.rows[0];

      const upd = await client.query(
        `UPDATE maintenance_schedules
         SET last_done_date = CURRENT_DATE,
             next_due_date = CURRENT_DATE + ($1 || ' days')::interval
         WHERE id = $2
         RETURNING *`,
        [s.frequency_days, id]
      );

      await client.query(
        `UPDATE equipment_assets
         SET last_service_date = CURRENT_DATE,
             next_service_date = CURRENT_DATE + ($1 || ' days')::interval
         WHERE id = $2`,
        [s.frequency_days, s.asset_id]
      );

      await logAudit(client, {
        userId: req.user.id,
        action: 'COMPLETE_PM_SCHEDULE',
        entityType: 'maintenance_schedule',
        entityId: id,
        details: { title: s.title, asset_id: s.asset_id },
      });

      return upd.rows[0];
    });

    res.json({ schedule });
  })
);

// =============================================================================
// 5. USERS & RBAC (Admin)
// =============================================================================
const VALID_ROLES = ['admin', 'waiter', 'cashier', 'kitchen', 'maintenance'];

router.get(
  '/users',
  requireRole('admin'),
  asyncHandler(async (_req, res) => {
    const { rows } = await query(
      `SELECT id, full_name, email, phone, role, is_active, last_login_at, created_at
       FROM users
       ORDER BY role ASC, full_name ASC`
    );
    res.json({ users: rows });
  })
);

router.post(
  '/users',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    requireFields(req.body, ['full_name', 'email', 'role', 'password']);
    const email = String(req.body.email).trim().toLowerCase();
    if (!isValidEmail(email)) throw new HttpError(400, 'Invalid email address.');
    if (!VALID_ROLES.includes(req.body.role)) throw new HttpError(400, 'Invalid role.');
    if (String(req.body.password).length < 6) throw new HttpError(400, 'Password must be at least 6 characters.');

    const hash = await bcrypt.hash(String(req.body.password), 10);
    const { rows } = await query(
      `INSERT INTO users (full_name, email, phone, role, password_hash)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, full_name, email, phone, role, is_active, created_at`,
      [String(req.body.full_name).trim(), email, req.body.phone || null, req.body.role, hash]
    );

    await logAudit({ query }, {
      userId: req.user.id,
      action: 'CREATE_USER',
      entityType: 'user',
      entityId: rows[0].id,
      details: { email, role: req.body.role },
    });

    res.status(201).json({ user: rows[0] });
  })
);

router.patch(
  '/users/:id',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const id = toPositiveInt(req.params.id, 'user id');
    const { full_name, phone, role, is_active, password } = req.body;
    if (role && !VALID_ROLES.includes(role)) throw new HttpError(400, 'Invalid role.');

    if (Number(req.user.id) === id && is_active === false) {
      throw new HttpError(400, 'You cannot deactivate your own account.');
    }

    let passwordHash = null;
    if (password) {
      if (String(password).length < 6) throw new HttpError(400, 'Password must be at least 6 characters.');
      passwordHash = await bcrypt.hash(String(password), 10);
    }

    const { rows } = await query(
      `UPDATE users
       SET full_name = COALESCE($1, full_name),
           phone = COALESCE($2, phone),
           role = COALESCE($3, role),
           is_active = COALESCE($4, is_active),
           password_hash = COALESCE($5, password_hash)
       WHERE id = $6
       RETURNING id, full_name, email, phone, role, is_active, last_login_at, created_at`,
      [full_name ?? null, phone !== undefined ? phone : null, role ?? null, is_active !== undefined ? Boolean(is_active) : null, passwordHash, id]
    );
    if (!rows.length) throw new HttpError(404, 'User not found.');
    res.json({ user: rows[0] });
  })
);

// =============================================================================
// 6. SETTINGS & AUDIT LOGS (Admin)
// =============================================================================
router.get(
  '/settings',
  requireRole('admin', 'cashier', 'waiter'),
  asyncHandler(async (_req, res) => {
    const { rows } = await query('SELECT * FROM restaurant_settings WHERE id = 1');
    res.json({ settings: rows[0] || null });
  })
);

router.patch(
  '/settings',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const {
      restaurant_name,
      tagline,
      address,
      phone,
      email,
      gstin,
      currency_symbol,
      cgst_percent,
      sgst_percent,
      service_charge_percent,
      receipt_footer,
    } = req.body;

    const cgst = cgst_percent !== undefined ? toNonNegativeNumber(cgst_percent, 'cgst_percent') : null;
    const sgst = sgst_percent !== undefined ? toNonNegativeNumber(sgst_percent, 'sgst_percent') : null;
    const taxTotal = cgst !== null && sgst !== null ? cgst + sgst : null;

    const { rows } = await query(
      `UPDATE restaurant_settings
       SET restaurant_name        = COALESCE($1, restaurant_name),
           tagline                = COALESCE($2, tagline),
           address                = COALESCE($3, address),
           phone                  = COALESCE($4, phone),
           email                  = COALESCE($5, email),
           gstin                  = COALESCE($6, gstin),
           currency_symbol        = COALESCE($7, currency_symbol),
           cgst_percent           = COALESCE($8, cgst_percent),
           sgst_percent           = COALESCE($9, sgst_percent),
           tax_rate_percent       = COALESCE($10, tax_rate_percent),
           service_charge_percent = COALESCE($11, service_charge_percent),
           receipt_footer         = COALESCE($12, receipt_footer)
       WHERE id = 1
       RETURNING *`,
      [
        restaurant_name ?? null,
        tagline ?? null,
        address ?? null,
        phone ?? null,
        email ?? null,
        gstin ?? null,
        currency_symbol ?? null,
        cgst,
        sgst,
        taxTotal,
        service_charge_percent !== undefined ? toNonNegativeNumber(service_charge_percent, 'service_charge_percent') : null,
        receipt_footer ?? null,
      ]
    );

    await logAudit({ query }, {
      userId: req.user.id,
      action: 'UPDATE_SETTINGS',
      entityType: 'settings',
      entityId: 1,
    });

    res.json({ settings: rows[0] });
  })
);

router.get(
  '/audit-logs',
  requireRole('admin'),
  asyncHandler(async (_req, res) => {
    const { rows } = await query(
      `SELECT al.*, u.full_name AS user_name, u.role AS user_role
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.user_id
       ORDER BY al.created_at DESC
       LIMIT 100`
    );
    res.json({ logs: rows });
  })
);

module.exports = router;
