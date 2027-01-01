-- =============================================================================
-- Restaurant Billing & Maintenance Tracking System — Idempotent Seed Script
-- Safe to run multiple times without creating duplicate records.
--
-- Seeded Demo Credentials:
--   admin@restaurant.local       / Admin@123  (admin)
--   cashier@restaurant.local     / Staff@123  (cashier)
--   waiter@restaurant.local      / Staff@123  (waiter)
--   kitchen@restaurant.local     / Staff@123  (kitchen)
--   maintenance@restaurant.local / Staff@123  (maintenance)
-- =============================================================================

BEGIN;

-- 1. Restaurant Settings (Singleton)
INSERT INTO restaurant_settings (
  id, restaurant_name, tagline, address, phone, email, gstin,
  currency_symbol, currency_code, tax_rate_percent, cgst_percent, sgst_percent,
  service_charge_percent, receipt_footer
) VALUES (
  1,
  'Saffron & Hearth Bistro',
  'Modern Indian Dining & Wood-Fired Kitchen',
  '42 Residency Road, Indiranagar, Bengaluru 560038',
  '+91 80 4123 4567',
  'hello@saffronandhearth.local',
  '29AABCS1429B1Z5',
  '₹',
  'INR',
  5.00,
  2.50,
  2.50,
  0.00,
  'Thank you for dining with us! Please visit again.'
)
ON CONFLICT (id) DO NOTHING;

-- 2. Demo Users (real bcryptjs hashes)
INSERT INTO users (full_name, email, phone, role, password_hash, is_active) VALUES
  ('Aarav Mehta',       'admin@restaurant.local',       '+91 98450 10001', 'admin',       '$2a$10$XSfCLfls7B.dBbH4gigLEum0zaYti.dfRayc1X8ugS0KJ5IyxQ4oO', true),
  ('Priya Nair',        'cashier@restaurant.local',     '+91 98450 10002', 'cashier',     '$2a$10$GbK/NxsEdH0KkbcBRdE.peF9oM0Mi.ePvQp8EZPN.ewHS07gI.RCe', true),
  ('Rohan Kulkarni',    'waiter@restaurant.local',      '+91 98450 10003', 'waiter',      '$2a$10$GbK/NxsEdH0KkbcBRdE.peF9oM0Mi.ePvQp8EZPN.ewHS07gI.RCe', true),
  ('Chef Kabir Sharma', 'kitchen@restaurant.local',     '+91 98450 10004', 'kitchen',     '$2a$10$GbK/NxsEdH0KkbcBRdE.peF9oM0Mi.ePvQp8EZPN.ewHS07gI.RCe', true),
  ('Vikram Rao',        'maintenance@restaurant.local', '+91 98450 10005', 'maintenance', '$2a$10$GbK/NxsEdH0KkbcBRdE.peF9oM0Mi.ePvQp8EZPN.ewHS07gI.RCe', true)
ON CONFLICT (email) DO NOTHING;

-- 3. Dining Tables
INSERT INTO dining_tables (table_code, display_name, section, capacity, status) VALUES
  ('T01', 'Window Two',   'Main Hall',      2, 'available'),
  ('T02', 'Booth One',    'Main Hall',      4, 'available'),
  ('T03', 'Booth Two',    'Main Hall',      4, 'available'),
  ('T04', 'Center Four',  'Main Hall',      4, 'available'),
  ('T05', 'Family Six',   'Main Hall',      6, 'available'),
  ('T06', 'Corner Two',   'Main Hall',      2, 'reserved'),
  ('P01', 'Garden Two',   'Patio',          2, 'available'),
  ('P02', 'Lantern Four', 'Patio',          4, 'available'),
  ('P03', 'Pergola Six',  'Patio',          6, 'cleaning'),
  ('P04', 'Breeze Four',  'Patio',          4, 'available'),
  ('D01', 'Chef Table',   'Private Dining', 8, 'available'),
  ('D02', 'Boardroom 10', 'Private Dining', 10, 'available')
ON CONFLICT (table_code) DO NOTHING;

-- 4. Menu Categories
INSERT INTO menu_categories (name, description, sort_order) VALUES
  ('Starters',        'Small plates and tandoor appetizers', 1),
  ('Main Course',     'Signature curries and slow-cooked classics', 2),
  ('Breads & Rice',   'Fresh clay-oven breads and aromatic biryanis', 3),
  ('Salads & Sides',  'Seasonal greens, raitas, and accompaniments', 4),
  ('Beverages',       'House coolers, chai, and mocktails', 5),
  ('Desserts',        'Traditional and contemporary sweet finishes', 6)
ON CONFLICT (name) DO NOTHING;

-- 5. Menu Items
INSERT INTO menu_items (category_id, sku, name, description, price, cost_price, is_veg, is_spicy, prep_time_minutes, station, sort_order)
SELECT c.id, v.sku, v.name, v.description, v.price, v.cost_price, v.is_veg, v.is_spicy, v.prep_time, v.station, v.sort_order
FROM (VALUES
  ('Starters', 'STR-01', 'Smoked Paneer Tikka',        'Char-grilled cottage cheese with mint chutney',         285.00,  95.00, true,  true,  14, 'Tandoor',     1),
  ('Starters', 'STR-02', 'Crispy Corn Pepper',         'Wok-tossed sweet corn with cracked black pepper',       225.00,  65.00, true,  true,  10, 'Hot Kitchen', 2),
  ('Starters', 'STR-03', 'Chicken Malai Kebab',        'Creamy cardamom-marinated tender chicken skewers',      345.00, 125.00, false, false, 16, 'Tandoor',     3),
  ('Starters', 'STR-04', 'Lamb Seekh Platter',         'Spiced minced lamb grilled over live charcoal',         395.00, 155.00, false, true,  18, 'Tandoor',     4),

  ('Main Course', 'MAN-01', 'Butter Chicken',          'Charred chicken simmered in velvety tomato makhani',    425.00, 145.00, false, false, 18, 'Hot Kitchen', 1),
  ('Main Course', 'MAN-02', 'Dal Makhani',             '24-hour slow-cooked black lentils finished with cream', 325.00,  85.00, true,  false, 12, 'Hot Kitchen', 2),
  ('Main Course', 'MAN-03', 'Kadhai Paneer',           'Cottage cheese tossed with bell peppers & fresh masala',345.00, 110.00, true,  true,  15, 'Hot Kitchen', 3),
  ('Main Course', 'MAN-04', 'Malabar Fish Curry',      'Coastal coconut gravy with flaky kingfish fillet',      465.00, 175.00, false, true,  20, 'Hot Kitchen', 4),
  ('Main Course', 'MAN-05', 'Smoked Rogan Josh',       'Aromatic Kashmiri lamb curry with fennel & saffron',    495.00, 195.00, false, true,  22, 'Hot Kitchen', 5),

  ('Breads & Rice', 'BRD-01', 'Garlic Butter Naan',    'Leavened flatbread brushed with roasted garlic butter',  75.00,  18.00, true,  false,  6, 'Tandoor',     1),
  ('Breads & Rice', 'BRD-02', 'Tandoori Roti',         'Whole wheat crisp flatbread from the clay oven',         45.00,  10.00, true,  false,  5, 'Tandoor',     2),
  ('Breads & Rice', 'BRD-03', 'Laccha Paratha',        'Flaky layered whole-wheat paratha',                      70.00,  16.00, true,  false,  7, 'Tandoor',     3),
  ('Breads & Rice', 'RIC-01', 'Hyderabadi Veg Biryani','Dum-cooked basmati rice with saffron & fried shallots', 335.00,  95.00, true,  true,  18, 'Hot Kitchen', 4),
  ('Breads & Rice', 'RIC-02', 'Awadhi Chicken Biryani','Fragrant layered chicken biryani with burani raita',    415.00, 140.00, false, true,  20, 'Hot Kitchen', 5),

  ('Salads & Sides', 'SLD-01', 'Roasted Beet & Feta',  'Baby arugula, citrus vinaigrette & toasted walnuts',    245.00,  80.00, true,  false,  8, 'Salad',       1),
  ('Salads & Sides', 'SLD-02', 'Burani Garlic Raita',  'Whipped curd with roasted garlic & cumin',              115.00,  30.00, true,  false,  4, 'Salad',       2),

  ('Beverages', 'BEV-01', 'Mango Mint Cooler',         'Alphonso pulp shaken with fresh mint & lime soda',      165.00,  40.00, true,  false,  5, 'Bar',         1),
  ('Beverages', 'BEV-02', 'Smoked Masala Lemonade',    'House spiced nimbu pani with black salt',               125.00,  25.00, true,  false,  4, 'Bar',         2),
  ('Beverages', 'BEV-03', 'Filter Coffee Tonic',       'Chilled South Indian decoction over citrus tonic',      185.00,  45.00, true,  false,  5, 'Bar',         3),
  ('Beverages', 'BEV-04', 'Masala Cutting Chai',       'Slow-brewed Assam tea with ginger & green cardamom',     85.00,  18.00, true,  false,  6, 'Bar',         4),

  ('Desserts', 'DST-01', 'Saffron Rasmalai Tres Leches','Fusion sponge soaked in cardamom saffron milk',        255.00,  70.00, true,  false,  6, 'Dessert',     1),
  ('Desserts', 'DST-02', 'Warm Gulab Jamun Sundae',    'Classic khoya dumplings with vanilla bean gelato',      215.00,  55.00, true,  false,  7, 'Dessert',     2)
) AS v(cat_name, sku, name, description, price, cost_price, is_veg, is_spicy, prep_time, station, sort_order)
JOIN menu_categories c ON c.name = v.cat_name
ON CONFLICT (sku) DO NOTHING;

-- 6. Inventory Items (includes intentional low-stock rows for alerts)
INSERT INTO inventory_items (sku, name, category, unit, current_stock, reorder_level, unit_cost, supplier_name, supplier_contact, last_restocked_at) VALUES
  ('ING-001', 'Fresh Paneer',         'Dairy',      'kg',  3.200,  5.000, 340.00, 'Nandini Fresh Farms',  '+91 98451 22001', now() - interval '2 days'),
  ('ING-002', 'Heavy Cooking Cream',  'Dairy',      'L',   4.000,  6.000, 260.00, 'Nandini Fresh Farms',  '+91 98451 22001', now() - interval '3 days'),
  ('ING-003', 'Chicken Breast',       'Protein',    'kg', 14.500,  8.000, 290.00, 'Metro Cold Chain',     '+91 98451 33002', now() - interval '1 day'),
  ('ING-004', 'Lamb Shoulder',        'Protein',    'kg',  6.500,  5.000, 680.00, 'Metro Cold Chain',     '+91 98451 33002', now() - interval '2 days'),
  ('ING-005', 'Aged Basmati Rice',    'Grains',     'kg', 42.000, 15.000, 135.00, 'Deccan Agro Foods',    '+91 98451 44003', now() - interval '7 days'),
  ('ING-006', 'Whole Black Urad Dal', 'Grains',     'kg', 18.000,  8.000, 145.00, 'Deccan Agro Foods',    '+91 98451 44003', now() - interval '6 days'),
  ('ING-007', 'San Marzano Tomato',   'Produce',    'kg',  4.500,  8.000,  95.00, 'GreenLeaf Market',     '+91 98451 55004', now() - interval '1 day'),
  ('ING-008', 'Fresh Coriander & Mint','Produce',   'bunch', 9.000, 12.000, 20.00, 'GreenLeaf Market',     '+91 98451 55004', now() - interval '1 day'),
  ('ING-009', 'Refined Flour (Maida)','Grains',     'kg', 25.000, 10.000,  52.00, 'Deccan Agro Foods',    '+91 98451 44003', now() - interval '5 days'),
  ('ING-010', 'Unsalted Butter',      'Dairy',      'kg',  8.400,  5.000, 520.00, 'Nandini Fresh Farms',  '+91 98451 22001', now() - interval '2 days'),
  ('ING-011', 'Charcoal Briquettes',  'Kitchen Fuel','kg', 38.000, 20.000,  58.00, 'Hearth Supply Co.',    '+91 98451 66005', now() - interval '4 days'),
  ('ING-012', 'Alphonso Mango Pulp',  'Beverages',  'L',   2.500,  4.000, 310.00, 'Ratnagiri Estates',    '+91 98451 77006', now() - interval '9 days')
ON CONFLICT (sku) DO NOTHING;

-- 7. Equipment Assets
INSERT INTO equipment_assets (asset_code, name, category, location, manufacturer, model_number, serial_number, purchase_date, warranty_expiry, last_service_date, next_service_date, status) VALUES
  ('EQ-001', 'Clay Tandoor Oven #1',       'Cooking',       'Tandoor Station',  'Bhatti Pro',      'TP-420',   'BP-2024-1102', '2024-03-15', '2027-03-15', CURRENT_DATE - 30, CURRENT_DATE + 30, 'operational'),
  ('EQ-002', 'Walk-In Cold Room',          'Refrigeration', 'Back Kitchen',     'Blue Star',       'CR-12X',   'BS-88412',     '2023-11-10', '2026-11-10', CURRENT_DATE - 45, CURRENT_DATE + 15, 'needs_attention'),
  ('EQ-003', 'Commercial Exhaust Hood #1', 'HVAC',          'Hot Kitchen',      'Faber Pro',       'EX-900',   'FP-31209',     '2024-01-20', '2027-01-20', CURRENT_DATE - 92, CURRENT_DATE - 2,  'needs_attention'),
  ('EQ-004', 'Under-Counter Chiller (Bar)','Refrigeration', 'Bar Counter',      'Voltas',          'UC-220',   'VT-44901',     '2024-06-01', '2027-06-01', CURRENT_DATE - 20, CURRENT_DATE + 40, 'operational'),
  ('EQ-005', '6-Burner Gas Range',         'Cooking',       'Hot Kitchen',      'Klenzoid',        'KR-6B',    'KZ-55012',     '2023-08-12', '2026-08-12', CURRENT_DATE - 15, CURRENT_DATE + 15, 'operational'),
  ('EQ-006', 'Main Hall Cassette AC #2',   'HVAC',          'Main Hall (East)', 'Daikin',          'FCAG-3T',  'DK-77231',     '2024-02-05', '2028-02-05', CURRENT_DATE - 60, CURRENT_DATE + 30, 'under_maintenance'),
  ('EQ-007', 'Commercial Dishwasher',      'Plumbing',      'Dish Pit',         'Winterhalter',    'PT-M',     'WH-90122',     '2024-05-18', '2027-05-18', CURRENT_DATE - 10, CURRENT_DATE + 20, 'operational'),
  ('EQ-008', 'Thermal Receipt Printer #1', 'POS Hardware',  'Cashier Desk',     'Epson',           'TM-T82III','EP-2025-0081', '2025-01-10', '2028-01-10', CURRENT_DATE - 5,  CURRENT_DATE + 85, 'operational')
ON CONFLICT (asset_code) DO NOTHING;

-- 8. Sample Maintenance Tickets
INSERT INTO maintenance_tickets (ticket_number, asset_id, table_id, title, description, ticket_type, priority, status, location, reported_by, assigned_to, vendor_name, estimated_cost, actual_cost, due_date)
SELECT v.ticket_number, a.id, dt.id, v.title, v.description, v.ticket_type, v.priority, v.status, v.location,
       rep.id, asg.id, v.vendor_name, v.est_cost, v.act_cost, v.due_date
FROM (VALUES
  ('MNT-1001', 'EQ-002', NULL,  'Walk-in chiller temp drifting to 7°C', 'Thermostat fluctuates during dinner rush; seal gasket looks worn.', 'corrective', 'critical', 'open',        'Back Kitchen',     'kitchen@restaurant.local',     'maintenance@restaurant.local', 'Blue Star Care', 4500.00,    0.00, CURRENT_DATE + 1),
  ('MNT-1002', 'EQ-006', 'T04', 'Cassette AC #2 condensate drip',       'Water dripping lightly near T04 during peak cooling hours.',          'corrective', 'high',     'in_progress', 'Main Hall (East)', 'waiter@restaurant.local',      'maintenance@restaurant.local', 'Daikin AMC',     2200.00,    0.00, CURRENT_DATE + 1),
  ('MNT-1003', 'EQ-003', NULL,  'Exhaust hood degreasing overdue',      'Quarterly baffle filter deep-clean past due date.',                   'preventive', 'high',     'open',        'Hot Kitchen',      'admin@restaurant.local',       'maintenance@restaurant.local', 'CleanDuct Ind.', 3800.00,    0.00, CURRENT_DATE),
  ('MNT-1004', 'EQ-001', NULL,  'Tandoor clay lining patch',            'Minor hairline crack sealed and re-seasoned.',                        'corrective', 'medium',   'resolved',    'Tandoor Station',  'kitchen@restaurant.local',     'maintenance@restaurant.local', 'Local Mason',    1500.00, 1450.00, CURRENT_DATE - 10),
  ('MNT-1005', 'EQ-008', NULL,  'Cashier printer roller clean',         'Paper feed cleaned and thermal head wiped.',                          'inspection', 'low',      'closed',      'Cashier Desk',     'cashier@restaurant.local',     'maintenance@restaurant.local', 'In-House',        300.00,  250.00, CURRENT_DATE - 4)
) AS v(ticket_number, asset_code, table_code, title, description, ticket_type, priority, status, location, rep_email, asg_email, vendor_name, est_cost, act_cost, due_date)
LEFT JOIN equipment_assets a ON a.asset_code = v.asset_code
LEFT JOIN dining_tables dt ON dt.table_code = v.table_code
LEFT JOIN users rep ON rep.email = v.rep_email
LEFT JOIN users asg ON asg.email = v.asg_email
ON CONFLICT (ticket_number) DO NOTHING;

-- 9. Preventive Maintenance Schedules (only insert if table is empty for idempotency)
INSERT INTO maintenance_schedules (asset_id, title, checklist, frequency_days, last_done_date, next_due_date, assigned_to)
SELECT a.id, v.title, v.checklist, v.freq, v.last_done, v.next_due, u.id
FROM (VALUES
  ('EQ-003', 'Exhaust Hood & Duct Deep Clean',     'Remove baffle filters, soak & degrease, inspect fan belt tension.', 90, CURRENT_DATE - 92, CURRENT_DATE - 2),
  ('EQ-002', 'Cold Room Coil & Gasket Inspection', 'Brush condenser fins, check door seal, calibrate probe.',           30, CURRENT_DATE - 28, CURRENT_DATE + 2),
  ('EQ-005', 'Gas Burner & Leak Safety Check',     'Soap-test manifold joints, clear burner ports, verify igniters.',   30, CURRENT_DATE - 15, CURRENT_DATE + 15),
  ('EQ-007', 'Dishwasher Descale & Spray Arms',    'Run descaling cycle, flush drain screen, verify rinse temp.',       14, CURRENT_DATE - 10, CURRENT_DATE + 4),
  ('EQ-001', 'Tandoor Season & Crack Audit',       'Inspect clay collar, check chimney draft, re-oil inner wall.',      60, CURRENT_DATE - 30, CURRENT_DATE + 30)
) AS v(asset_code, title, checklist, freq, last_done, next_due)
JOIN equipment_assets a ON a.asset_code = v.asset_code
LEFT JOIN users u ON u.email = 'maintenance@restaurant.local'
WHERE NOT EXISTS (
  SELECT 1 FROM maintenance_schedules ms WHERE ms.asset_id = a.id AND ms.title = v.title
);

-- 10. Historical Paid Orders / Invoices (for Dashboard charts & Reports on first run)
DO $$
DECLARE
  v_waiter_id bigint;
  v_cashier_id bigint;
  v_table_id bigint;
  v_order_id bigint;
  v_inv_id bigint;
  v_item1 record;
  v_item2 record;
  v_day integer;
  v_ord_num text;
  v_inv_num text;
  v_subtotal numeric(12,2);
  v_cgst numeric(12,2);
  v_sgst numeric(12,2);
  v_grand numeric(12,2);
  v_method text;
  v_ts timestamptz;
BEGIN
  IF EXISTS (SELECT 1 FROM orders WHERE order_number LIKE 'ORD-SEED-%') THEN
    RETURN;
  END IF;

  SELECT id INTO v_waiter_id FROM users WHERE email = 'waiter@restaurant.local';
  SELECT id INTO v_cashier_id FROM users WHERE email = 'cashier@restaurant.local';
  SELECT id INTO v_table_id FROM dining_tables WHERE table_code = 'T02';
  SELECT id, name, price, station, is_veg INTO v_item1 FROM menu_items WHERE sku = 'MAN-01';
  SELECT id, name, price, station, is_veg INTO v_item2 FROM menu_items WHERE sku = 'BRD-01';

  FOR v_day IN 0..6 LOOP
    v_ts := (CURRENT_DATE - (v_day || ' days')::interval) + interval '19 hours 30 minutes';
    v_ord_num := 'ORD-SEED-' || v_day;
    v_inv_num := 'INV-SEED-' || LPAD((v_day + 1)::text, 4, '0');
    v_subtotal := ROUND(((v_item1.price * (2 + (v_day % 2))) + (v_item2.price * 4))::numeric, 2);
    v_cgst := ROUND((v_subtotal * 0.025)::numeric, 2);
    v_sgst := ROUND((v_subtotal * 0.025)::numeric, 2);
    v_grand := ROUND((v_subtotal + v_cgst + v_sgst)::numeric, 0);
    v_method := CASE (v_day % 3) WHEN 0 THEN 'upi' WHEN 1 THEN 'card' ELSE 'cash' END;

    INSERT INTO orders (
      order_number, order_type, table_id, customer_name, guest_count, status,
      subtotal, tax_amount, total_amount, created_by, closed_at, created_at
    ) VALUES (
      v_ord_num, 'dine_in', v_table_id, 'Guest Party #' || (v_day + 1), 3, 'paid',
      v_subtotal, v_cgst + v_sgst, v_grand, v_waiter_id, v_ts, v_ts - interval '45 minutes'
    ) RETURNING id INTO v_order_id;

    INSERT INTO order_items (order_id, menu_item_id, item_name, station, is_veg, unit_price, quantity, line_total, status, created_at) VALUES
      (v_order_id, v_item1.id, v_item1.name, v_item1.station, v_item1.is_veg, v_item1.price, 2 + (v_day % 2), v_item1.price * (2 + (v_day % 2)), 'served', v_ts - interval '40 minutes'),
      (v_order_id, v_item2.id, v_item2.name, v_item2.station, v_item2.is_veg, v_item2.price, 4, v_item2.price * 4, 'served', v_ts - interval '40 minutes');

    INSERT INTO invoices (
      invoice_number, order_id, customer_name, subtotal, discount_amount, tax_rate_percent,
      cgst_amount, sgst_amount, tax_amount, service_charge, round_off, grand_total,
      paid_amount, status, issued_by, issued_at, paid_at
    ) VALUES (
      v_inv_num, v_order_id, 'Guest Party #' || (v_day + 1), v_subtotal, 0, 5.00,
      v_cgst, v_sgst, v_cgst + v_sgst, 0, v_grand - (v_subtotal + v_cgst + v_sgst), v_grand,
      v_grand, 'paid', v_cashier_id, v_ts, v_ts
    ) RETURNING id INTO v_inv_id;

    INSERT INTO payments (invoice_id, method, amount, reference_no, received_by, paid_at) VALUES
      (v_inv_id, v_method, v_grand, 'TXN-SEED-' || v_day, v_cashier_id, v_ts);
  END LOOP;
END $$;

COMMIT;
