const express = require('express');
const { query, logAudit } = require('../db/pool');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { asyncHandler, HttpError } = require('../middleware/errorHandler');
const { requireFields, toPositiveInt } = require('../utils/validation');

const router = express.Router();
const VALID_STATUSES = ['available', 'occupied', 'reserved', 'billing', 'cleaning', 'maintenance'];

router.use(authenticateToken);

// GET /api/tables — All authenticated roles can view floor plan summary
router.get(
  '/',
  requireRole('admin', 'waiter', 'cashier', 'kitchen', 'maintenance'),
  asyncHandler(async (req, res) => {
    const { section, status } = req.query;
    const conditions = [];
    const params = [];

    if (section) {
      params.push(section);
      conditions.push(`t.section = $${params.length}`);
    }
    if (status && VALID_STATUSES.includes(status)) {
      params.push(status);
      conditions.push(`t.status = $${params.length}`);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await query(
      `SELECT
         t.*,
         o.order_number AS active_order_number,
         o.status AS active_order_status,
         o.total_amount AS active_order_total,
         o.guest_count AS active_guest_count,
         o.created_at AS active_order_created_at,
         COALESCE(item_counts.item_count, 0)::int AS active_item_count,
         COALESCE(open_tickets.open_ticket_count, 0)::int AS open_ticket_count
       FROM dining_tables t
       LEFT JOIN orders o ON o.id = t.active_order_id
       LEFT JOIN LATERAL (
         SELECT SUM(oi.quantity) AS item_count
         FROM order_items oi
         WHERE oi.order_id = t.active_order_id AND oi.status <> 'voided'
       ) item_counts ON true
       LEFT JOIN LATERAL (
         SELECT COUNT(*) AS open_ticket_count
         FROM maintenance_tickets mt
         WHERE mt.table_id = t.id AND mt.status IN ('open', 'in_progress', 'on_hold')
       ) open_tickets ON true
       ${whereClause}
       ORDER BY t.section ASC, t.table_code ASC`,
      params
    );

    const summary = rows.reduce(
      (acc, table) => {
        acc.total += 1;
        acc[table.status] = (acc[table.status] || 0) + 1;
        return acc;
      },
      { total: 0, available: 0, occupied: 0, reserved: 0, billing: 0, cleaning: 0, maintenance: 0 }
    );

    res.json({ tables: rows, summary });
  })
);

// POST /api/tables — Admin creates table
router.post(
  '/',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    requireFields(req.body, ['table_code', 'display_name', 'capacity']);
    const tableCode = String(req.body.table_code).trim().toUpperCase();
    const displayName = String(req.body.display_name).trim();
    const section = String(req.body.section || 'Main Hall').trim();
    const capacity = toPositiveInt(req.body.capacity, 'capacity');
    const notes = req.body.notes ? String(req.body.notes).trim() : null;

    const { rows } = await query(
      `INSERT INTO dining_tables (table_code, display_name, section, capacity, notes)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [tableCode, displayName, section, capacity, notes]
    );

    await logAudit({ query }, {
      userId: req.user.id,
      action: 'CREATE_TABLE',
      entityType: 'dining_table',
      entityId: rows[0].id,
      details: { table_code: tableCode, section, capacity },
    });

    res.status(201).json({ table: rows[0] });
  })
);

// PATCH /api/tables/:id — Update table details (admin)
router.patch(
  '/:id',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const id = toPositiveInt(req.params.id, 'table id');
    const { display_name, section, capacity, notes, status } = req.body;

    if (status && !VALID_STATUSES.includes(status)) {
      throw new HttpError(400, `Invalid status. Allowed: ${VALID_STATUSES.join(', ')}`);
    }

    const { rows } = await query(
      `UPDATE dining_tables
       SET display_name = COALESCE($1, display_name),
           section      = COALESCE($2, section),
           capacity     = COALESCE($3, capacity),
           notes        = COALESCE($4, notes),
           status       = COALESCE($5, status)
       WHERE id = $6
       RETURNING *`,
      [
        display_name ?? null,
        section ?? null,
        capacity !== undefined ? toPositiveInt(capacity, 'capacity') : null,
        notes !== undefined ? notes : null,
        status ?? null,
        id,
      ]
    );

    if (!rows.length) throw new HttpError(404, 'Table not found.');
    res.json({ table: rows[0] });
  })
);

// PATCH /api/tables/:id/status — Quick status toggle for floor & maintenance staff
router.patch(
  '/:id/status',
  requireRole('admin', 'waiter', 'cashier', 'maintenance'),
  asyncHandler(async (req, res) => {
    const id = toPositiveInt(req.params.id, 'table id');
    requireFields(req.body, ['status']);
    const status = String(req.body.status).trim();

    if (!VALID_STATUSES.includes(status)) {
      throw new HttpError(400, `Invalid status. Allowed: ${VALID_STATUSES.join(', ')}`);
    }

    const existing = await query('SELECT * FROM dining_tables WHERE id = $1', [id]);
    if (!existing.rows.length) throw new HttpError(404, 'Table not found.');

    if (existing.rows[0].active_order_id && status === 'available') {
      throw new HttpError(400, 'Cannot mark table available while an active order is open. Settle or cancel the order first.');
    }

    const { rows } = await query(
      `UPDATE dining_tables
       SET status = $1,
           notes = COALESCE($2, notes)
       WHERE id = $3
       RETURNING *`,
      [status, req.body.notes !== undefined ? req.body.notes : null, id]
    );

    await logAudit({ query }, {
      userId: req.user.id,
      action: 'UPDATE_TABLE_STATUS',
      entityType: 'dining_table',
      entityId: id,
      details: { from: existing.rows[0].status, to: status },
    });

    res.json({ table: rows[0] });
  })
);

// DELETE /api/tables/:id — Admin deletes unused table
router.delete(
  '/:id',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const id = toPositiveInt(req.params.id, 'table id');
    const check = await query('SELECT active_order_id FROM dining_tables WHERE id = $1', [id]);
    if (!check.rows.length) throw new HttpError(404, 'Table not found.');
    if (check.rows[0].active_order_id) {
      throw new HttpError(400, 'Cannot delete a table with an active order.');
    }
    await query('DELETE FROM dining_tables WHERE id = $1', [id]);
    res.json({ message: 'Table deleted.' });
  })
);

module.exports = router;
