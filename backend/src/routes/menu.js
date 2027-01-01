const express = require('express');
const { query, logAudit } = require('../db/pool');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { asyncHandler, HttpError } = require('../middleware/errorHandler');
const { requireFields, toPositiveInt, toNonNegativeNumber } = require('../utils/validation');

const router = express.Router();
const VALID_STATIONS = ['Hot Kitchen', 'Tandoor', 'Bar', 'Dessert', 'Salad'];

router.use(authenticateToken);

// GET /api/menu — Returns categories + items with optional filters
router.get(
  '/',
  requireRole('admin', 'waiter', 'cashier', 'kitchen', 'maintenance'),
  asyncHandler(async (req, res) => {
    const { category_id, search, only_available, is_veg, station } = req.query;

    const catRes = await query(
      `SELECT c.*, COUNT(m.id)::int AS item_count
       FROM menu_categories c
       LEFT JOIN menu_items m ON m.category_id = c.id
       WHERE c.is_active = true
       GROUP BY c.id
       ORDER BY c.sort_order ASC, c.name ASC`
    );

    const conditions = [];
    const params = [];

    if (category_id) {
      params.push(toPositiveInt(category_id, 'category_id'));
      conditions.push(`m.category_id = $${params.length}`);
    }
    if (only_available === 'true') {
      conditions.push('m.is_available = true');
    }
    if (is_veg === 'true') {
      conditions.push('m.is_veg = true');
    } else if (is_veg === 'false') {
      conditions.push('m.is_veg = false');
    }
    if (station && VALID_STATIONS.includes(station)) {
      params.push(station);
      conditions.push(`m.station = $${params.length}`);
    }
    if (search && String(search).trim()) {
      params.push(`%${String(search).trim()}%`);
      conditions.push(`(m.name ILIKE $${params.length} OR m.description ILIKE $${params.length} OR m.sku ILIKE $${params.length})`);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const itemRes = await query(
      `SELECT m.*, c.name AS category_name
       FROM menu_items m
       JOIN menu_categories c ON c.id = m.category_id
       ${whereClause}
       ORDER BY c.sort_order ASC, m.sort_order ASC, m.name ASC`,
      params
    );

    res.json({ categories: catRes.rows, items: itemRes.rows, stations: VALID_STATIONS });
  })
);

// POST /api/menu/categories
router.post(
  '/categories',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    requireFields(req.body, ['name']);
    const name = String(req.body.name).trim();
    const description = req.body.description ? String(req.body.description).trim() : null;
    const sortOrder = Number.isInteger(Number(req.body.sort_order)) ? Number(req.body.sort_order) : 0;

    const { rows } = await query(
      `INSERT INTO menu_categories (name, description, sort_order)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [name, description, sortOrder]
    );

    res.status(201).json({ category: rows[0] });
  })
);

// PATCH /api/menu/categories/:id
router.patch(
  '/categories/:id',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const id = toPositiveInt(req.params.id, 'category id');
    const { name, description, sort_order, is_active } = req.body;

    const { rows } = await query(
      `UPDATE menu_categories
       SET name = COALESCE($1, name),
           description = COALESCE($2, description),
           sort_order = COALESCE($3, sort_order),
           is_active = COALESCE($4, is_active)
       WHERE id = $5
       RETURNING *`,
      [
        name ?? null,
        description !== undefined ? description : null,
        sort_order !== undefined ? Number(sort_order) : null,
        is_active !== undefined ? Boolean(is_active) : null,
        id,
      ]
    );

    if (!rows.length) throw new HttpError(404, 'Category not found.');
    res.json({ category: rows[0] });
  })
);

// POST /api/menu/items
router.post(
  '/items',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    requireFields(req.body, ['category_id', 'name', 'price']);
    const categoryId = toPositiveInt(req.body.category_id, 'category_id');
    const name = String(req.body.name).trim();
    const sku = req.body.sku ? String(req.body.sku).trim().toUpperCase() : null;
    const description = req.body.description ? String(req.body.description).trim() : null;
    const price = toNonNegativeNumber(req.body.price, 'price');
    const costPrice = req.body.cost_price !== undefined ? toNonNegativeNumber(req.body.cost_price, 'cost_price') : 0;
    const isVeg = req.body.is_veg !== undefined ? Boolean(req.body.is_veg) : true;
    const isSpicy = req.body.is_spicy !== undefined ? Boolean(req.body.is_spicy) : false;
    const prepTime = req.body.prep_time_minutes !== undefined ? toNonNegativeNumber(req.body.prep_time_minutes, 'prep_time_minutes') : 15;
    const station = VALID_STATIONS.includes(req.body.station) ? req.body.station : 'Hot Kitchen';
    const isAvailable = req.body.is_available !== undefined ? Boolean(req.body.is_available) : true;

    const { rows } = await query(
      `INSERT INTO menu_items
         (category_id, sku, name, description, price, cost_price, is_veg, is_spicy, prep_time_minutes, station, is_available)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [categoryId, sku, name, description, price, costPrice, isVeg, isSpicy, Math.round(prepTime), station, isAvailable]
    );

    await logAudit({ query }, {
      userId: req.user.id,
      action: 'CREATE_MENU_ITEM',
      entityType: 'menu_item',
      entityId: rows[0].id,
      details: { name, price, station },
    });

    res.status(201).json({ item: rows[0] });
  })
);

// PATCH /api/menu/items/:id
router.patch(
  '/items/:id',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const id = toPositiveInt(req.params.id, 'menu item id');
    const {
      category_id,
      sku,
      name,
      description,
      price,
      cost_price,
      is_veg,
      is_spicy,
      prep_time_minutes,
      station,
      is_available,
    } = req.body;

    if (station !== undefined && !VALID_STATIONS.includes(station)) {
      throw new HttpError(400, `Invalid station. Allowed: ${VALID_STATIONS.join(', ')}`);
    }

    const { rows } = await query(
      `UPDATE menu_items
       SET category_id       = COALESCE($1, category_id),
           sku               = COALESCE($2, sku),
           name              = COALESCE($3, name),
           description       = COALESCE($4, description),
           price             = COALESCE($5, price),
           cost_price        = COALESCE($6, cost_price),
           is_veg            = COALESCE($7, is_veg),
           is_spicy          = COALESCE($8, is_spicy),
           prep_time_minutes = COALESCE($9, prep_time_minutes),
           station           = COALESCE($10, station),
           is_available      = COALESCE($11, is_available)
       WHERE id = $12
       RETURNING *`,
      [
        category_id !== undefined ? toPositiveInt(category_id, 'category_id') : null,
        sku !== undefined ? (sku ? String(sku).trim().toUpperCase() : null) : null,
        name !== undefined ? String(name).trim() : null,
        description !== undefined ? description : null,
        price !== undefined ? toNonNegativeNumber(price, 'price') : null,
        cost_price !== undefined ? toNonNegativeNumber(cost_price, 'cost_price') : null,
        is_veg !== undefined ? Boolean(is_veg) : null,
        is_spicy !== undefined ? Boolean(is_spicy) : null,
        prep_time_minutes !== undefined ? Math.round(toNonNegativeNumber(prep_time_minutes, 'prep_time_minutes')) : null,
        station ?? null,
        is_available !== undefined ? Boolean(is_available) : null,
        id,
      ]
    );

    if (!rows.length) throw new HttpError(404, 'Menu item not found.');
    res.json({ item: rows[0] });
  })
);

// PATCH /api/menu/items/:id/availability — Quick 86 / stock toggle for kitchen & admin
router.patch(
  '/items/:id/availability',
  requireRole('admin', 'kitchen'),
  asyncHandler(async (req, res) => {
    const id = toPositiveInt(req.params.id, 'menu item id');
    if (typeof req.body.is_available !== 'boolean') {
      throw new HttpError(400, 'is_available boolean is required.');
    }

    const { rows } = await query(
      `UPDATE menu_items SET is_available = $1 WHERE id = $2 RETURNING *`,
      [req.body.is_available, id]
    );
    if (!rows.length) throw new HttpError(404, 'Menu item not found.');

    await logAudit({ query }, {
      userId: req.user.id,
      action: req.body.is_available ? 'MENU_ITEM_AVAILABLE' : 'MENU_ITEM_86',
      entityType: 'menu_item',
      entityId: id,
      details: { name: rows[0].name },
    });

    res.json({ item: rows[0] });
  })
);

// DELETE /api/menu/items/:id
router.delete(
  '/items/:id',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const id = toPositiveInt(req.params.id, 'menu item id');
    const { rowCount } = await query('DELETE FROM menu_items WHERE id = $1', [id]);
    if (!rowCount) throw new HttpError(404, 'Menu item not found.');
    res.json({ message: 'Menu item deleted.' });
  })
);

module.exports = router;
