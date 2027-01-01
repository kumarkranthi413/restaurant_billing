-- =============================================================================
-- Restaurant Billing & Maintenance Tracking System — PostgreSQL Schema
-- Idempotent migration script following Postgres best practices:
--   * bigint generated always as identity primary keys
--   * text + CHECK constraints instead of rigid enums
--   * timestamptz for all timestamps
--   * numeric for money & inventory quantities (exact decimal arithmetic)
--   * explicit B-tree indexes on all foreign key & hot filter columns
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Restaurant Settings (Singleton configuration row, id = 1)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS restaurant_settings (
  id                     bigint PRIMARY KEY DEFAULT 1,
  restaurant_name        text NOT NULL DEFAULT 'Saffron & Hearth Bistro',
  tagline                text NOT NULL DEFAULT 'Modern Dining & Wood-Fired Kitchen',
  address                text NOT NULL DEFAULT '42 Residency Road, Indiranagar, Bengaluru 560038',
  phone                  text NOT NULL DEFAULT '+91 80 4123 4567',
  email                  text NOT NULL DEFAULT 'hello@saffronandhearth.local',
  gstin                  text NOT NULL DEFAULT '29AABCS1429B1Z5',
  currency_symbol        text NOT NULL DEFAULT '₹',
  currency_code          text NOT NULL DEFAULT 'INR',
  tax_rate_percent       numeric(5,2) NOT NULL DEFAULT 5.00 CHECK (tax_rate_percent >= 0 AND tax_rate_percent <= 100),
  cgst_percent           numeric(5,2) NOT NULL DEFAULT 2.50 CHECK (cgst_percent >= 0 AND cgst_percent <= 50),
  sgst_percent           numeric(5,2) NOT NULL DEFAULT 2.50 CHECK (sgst_percent >= 0 AND sgst_percent <= 50),
  service_charge_percent numeric(5,2) NOT NULL DEFAULT 0.00 CHECK (service_charge_percent >= 0 AND service_charge_percent <= 30),
  receipt_footer         text NOT NULL DEFAULT 'Thank you for dining with us! Please visit again.',
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT restaurant_settings_singleton CHECK (id = 1)
);

-- -----------------------------------------------------------------------------
-- 2. Users & RBAC
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  full_name     text NOT NULL,
  email         text NOT NULL UNIQUE,
  phone         text,
  role          text NOT NULL CHECK (role IN ('admin', 'waiter', 'cashier', 'kitchen', 'maintenance')),
  password_hash text NOT NULL,
  is_active     boolean NOT NULL DEFAULT true,
  last_login_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS users_role_active_idx ON users (role, is_active);

-- -----------------------------------------------------------------------------
-- 3. Dining Tables
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS dining_tables (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  table_code       text NOT NULL UNIQUE,
  display_name     text NOT NULL,
  section          text NOT NULL DEFAULT 'Main Hall',
  capacity         integer NOT NULL CHECK (capacity > 0 AND capacity <= 50),
  status           text NOT NULL DEFAULT 'available'
                     CHECK (status IN ('available', 'occupied', 'reserved', 'billing', 'cleaning', 'maintenance')),
  active_order_id  bigint,
  notes            text,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dining_tables_status_idx ON dining_tables (status);
CREATE INDEX IF NOT EXISTS dining_tables_section_idx ON dining_tables (section);

-- -----------------------------------------------------------------------------
-- 4. Menu Categories & Menu Items
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS menu_categories (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name        text NOT NULL UNIQUE,
  description text,
  sort_order  integer NOT NULL DEFAULT 0,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS menu_items (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  category_id        bigint NOT NULL REFERENCES menu_categories(id) ON DELETE RESTRICT,
  sku                text UNIQUE,
  name               text NOT NULL,
  description        text,
  price              numeric(10,2) NOT NULL CHECK (price >= 0),
  cost_price         numeric(10,2) NOT NULL DEFAULT 0 CHECK (cost_price >= 0),
  is_veg             boolean NOT NULL DEFAULT true,
  is_spicy           boolean NOT NULL DEFAULT false,
  prep_time_minutes  integer NOT NULL DEFAULT 15 CHECK (prep_time_minutes >= 0),
  station            text NOT NULL DEFAULT 'Hot Kitchen'
                       CHECK (station IN ('Hot Kitchen', 'Tandoor', 'Bar', 'Dessert', 'Salad')),
  is_available       boolean NOT NULL DEFAULT true,
  sort_order         integer NOT NULL DEFAULT 0,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT menu_items_category_name_unique UNIQUE (category_id, name)
);

CREATE INDEX IF NOT EXISTS menu_items_category_id_idx ON menu_items (category_id);
CREATE INDEX IF NOT EXISTS menu_items_available_idx ON menu_items (is_available, station);

-- -----------------------------------------------------------------------------
-- 5. Inventory Items & Stock Movements
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS inventory_items (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sku              text NOT NULL UNIQUE,
  name             text NOT NULL,
  category         text NOT NULL DEFAULT 'Pantry',
  unit             text NOT NULL,
  current_stock    numeric(12,3) NOT NULL DEFAULT 0 CHECK (current_stock >= 0),
  reorder_level    numeric(12,3) NOT NULL DEFAULT 0 CHECK (reorder_level >= 0),
  unit_cost        numeric(10,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  supplier_name    text,
  supplier_contact text,
  last_restocked_at timestamptz,
  is_active        boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS inventory_items_category_idx ON inventory_items (category);
CREATE INDEX IF NOT EXISTS inventory_items_low_stock_idx ON inventory_items (current_stock, reorder_level) WHERE is_active = true;

CREATE TABLE IF NOT EXISTS inventory_movements (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  inventory_item_id bigint NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
  movement_type     text NOT NULL CHECK (movement_type IN ('restock', 'usage', 'waste', 'adjustment')),
  quantity_delta    numeric(12,3) NOT NULL,
  previous_stock    numeric(12,3) NOT NULL,
  new_stock         numeric(12,3) NOT NULL,
  unit_cost         numeric(10,2),
  reference_note    text,
  created_by        bigint REFERENCES users(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS inventory_movements_item_id_idx ON inventory_movements (inventory_item_id);
CREATE INDEX IF NOT EXISTS inventory_movements_created_by_idx ON inventory_movements (created_by);
CREATE INDEX IF NOT EXISTS inventory_movements_created_at_idx ON inventory_movements (created_at DESC);

-- -----------------------------------------------------------------------------
-- 6. Orders, Order Items & Kitchen Order Tickets (KOT)
-- -----------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS order_number_seq START WITH 1001;
CREATE SEQUENCE IF NOT EXISTS kot_number_seq START WITH 5001;
CREATE SEQUENCE IF NOT EXISTS invoice_number_seq START WITH 1;

CREATE TABLE IF NOT EXISTS orders (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_number     text NOT NULL UNIQUE,
  order_type       text NOT NULL DEFAULT 'dine_in' CHECK (order_type IN ('dine_in', 'takeaway', 'delivery')),
  table_id         bigint REFERENCES dining_tables(id) ON DELETE SET NULL,
  customer_name    text,
  customer_phone   text,
  guest_count      integer NOT NULL DEFAULT 1 CHECK (guest_count > 0 AND guest_count <= 100),
  status           text NOT NULL DEFAULT 'open'
                     CHECK (status IN ('open', 'sent', 'preparing', 'ready', 'served', 'billed', 'paid', 'cancelled')),
  subtotal         numeric(12,2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  discount_type    text CHECK (discount_type IN ('percent', 'fixed') OR discount_type IS NULL),
  discount_value   numeric(10,2) NOT NULL DEFAULT 0 CHECK (discount_value >= 0),
  discount_amount  numeric(12,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  tax_amount       numeric(12,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  service_charge   numeric(12,2) NOT NULL DEFAULT 0 CHECK (service_charge >= 0),
  total_amount     numeric(12,2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  notes            text,
  created_by       bigint REFERENCES users(id) ON DELETE SET NULL,
  closed_at        timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS orders_table_id_idx ON orders (table_id);
CREATE INDEX IF NOT EXISTS orders_created_by_idx ON orders (created_by);
CREATE INDEX IF NOT EXISTS orders_status_created_idx ON orders (status, created_at DESC);
CREATE INDEX IF NOT EXISTS orders_created_at_idx ON orders (created_at DESC);

-- Deferred FK from dining_tables.active_order_id -> orders.id (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'dining_tables_active_order_id_fkey'
      AND conrelid = 'dining_tables'::regclass
  ) THEN
    ALTER TABLE dining_tables
      ADD CONSTRAINT dining_tables_active_order_id_fkey
      FOREIGN KEY (active_order_id) REFERENCES orders(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS dining_tables_active_order_id_idx ON dining_tables (active_order_id);

CREATE TABLE IF NOT EXISTS kot_tickets (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kot_number   text NOT NULL UNIQUE,
  order_id     bigint NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  station      text NOT NULL DEFAULT 'Hot Kitchen',
  status       text NOT NULL DEFAULT 'queued'
                 CHECK (status IN ('queued', 'preparing', 'ready', 'served', 'cancelled')),
  priority     text NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'rush')),
  notes        text,
  fired_by     bigint REFERENCES users(id) ON DELETE SET NULL,
  started_at   timestamptz,
  ready_at     timestamptz,
  served_at    timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS kot_tickets_order_id_idx ON kot_tickets (order_id);
CREATE INDEX IF NOT EXISTS kot_tickets_fired_by_idx ON kot_tickets (fired_by);
CREATE INDEX IF NOT EXISTS kot_tickets_active_idx ON kot_tickets (status, created_at ASC);

CREATE TABLE IF NOT EXISTS order_items (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id     bigint NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  menu_item_id bigint REFERENCES menu_items(id) ON DELETE SET NULL,
  kot_id       bigint REFERENCES kot_tickets(id) ON DELETE SET NULL,
  item_name    text NOT NULL,
  station      text NOT NULL DEFAULT 'Hot Kitchen',
  is_veg       boolean NOT NULL DEFAULT true,
  unit_price   numeric(10,2) NOT NULL CHECK (unit_price >= 0),
  quantity     integer NOT NULL CHECK (quantity > 0),
  line_total   numeric(12,2) NOT NULL CHECK (line_total >= 0),
  notes        text,
  status       text NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'queued', 'preparing', 'ready', 'served', 'voided')),
  void_reason  text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS order_items_order_id_idx ON order_items (order_id);
CREATE INDEX IF NOT EXISTS order_items_menu_item_id_idx ON order_items (menu_item_id);
CREATE INDEX IF NOT EXISTS order_items_kot_id_idx ON order_items (kot_id);
CREATE INDEX IF NOT EXISTS order_items_status_idx ON order_items (status);

-- -----------------------------------------------------------------------------
-- 7. Invoices & Payments
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS invoices (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  invoice_number  text NOT NULL UNIQUE,
  order_id        bigint NOT NULL UNIQUE REFERENCES orders(id) ON DELETE RESTRICT,
  customer_name   text,
  customer_phone  text,
  subtotal        numeric(12,2) NOT NULL CHECK (subtotal >= 0),
  discount_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  tax_rate_percent numeric(5,2) NOT NULL DEFAULT 5.00,
  cgst_amount     numeric(12,2) NOT NULL DEFAULT 0 CHECK (cgst_amount >= 0),
  sgst_amount     numeric(12,2) NOT NULL DEFAULT 0 CHECK (sgst_amount >= 0),
  tax_amount      numeric(12,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  service_charge  numeric(12,2) NOT NULL DEFAULT 0 CHECK (service_charge >= 0),
  round_off       numeric(6,2) NOT NULL DEFAULT 0,
  grand_total     numeric(12,2) NOT NULL CHECK (grand_total >= 0),
  paid_amount     numeric(12,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  status          text NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'partial', 'paid', 'voided')),
  issued_by       bigint REFERENCES users(id) ON DELETE SET NULL,
  issued_at       timestamptz NOT NULL DEFAULT now(),
  paid_at         timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS invoices_issued_by_idx ON invoices (issued_by);
CREATE INDEX IF NOT EXISTS invoices_status_issued_idx ON invoices (status, issued_at DESC);
CREATE INDEX IF NOT EXISTS invoices_paid_at_idx ON invoices (paid_at DESC) WHERE status = 'paid';

CREATE TABLE IF NOT EXISTS payments (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  invoice_id      bigint NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  method          text NOT NULL CHECK (method IN ('cash', 'card', 'upi', 'wallet', 'other')),
  amount          numeric(12,2) NOT NULL CHECK (amount > 0),
  reference_no    text,
  received_by     bigint REFERENCES users(id) ON DELETE SET NULL,
  paid_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS payments_invoice_id_idx ON payments (invoice_id);
CREATE INDEX IF NOT EXISTS payments_received_by_idx ON payments (received_by);
CREATE INDEX IF NOT EXISTS payments_paid_at_idx ON payments (paid_at DESC);

-- -----------------------------------------------------------------------------
-- 8. Equipment Registry & Maintenance Tracking
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS equipment_assets (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  asset_code        text NOT NULL UNIQUE,
  name              text NOT NULL,
  category          text NOT NULL CHECK (category IN ('Cooking', 'Refrigeration', 'HVAC', 'Plumbing', 'Electrical', 'POS Hardware', 'Furniture', 'Safety')),
  location          text NOT NULL,
  manufacturer      text,
  model_number      text,
  serial_number     text,
  purchase_date     date,
  warranty_expiry   date,
  last_service_date date,
  next_service_date date,
  status            text NOT NULL DEFAULT 'operational'
                      CHECK (status IN ('operational', 'needs_attention', 'under_maintenance', 'out_of_service')),
  notes             text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS equipment_assets_status_idx ON equipment_assets (status);
CREATE INDEX IF NOT EXISTS equipment_assets_next_service_idx ON equipment_assets (next_service_date);

CREATE TABLE IF NOT EXISTS maintenance_tickets (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_number    text NOT NULL UNIQUE,
  asset_id         bigint REFERENCES equipment_assets(id) ON DELETE SET NULL,
  table_id         bigint REFERENCES dining_tables(id) ON DELETE SET NULL,
  title            text NOT NULL,
  description      text NOT NULL,
  ticket_type      text NOT NULL DEFAULT 'corrective' CHECK (ticket_type IN ('corrective', 'preventive', 'inspection', 'cleaning')),
  priority         text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  status           text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'on_hold', 'resolved', 'closed')),
  location         text,
  reported_by      bigint REFERENCES users(id) ON DELETE SET NULL,
  assigned_to      bigint REFERENCES users(id) ON DELETE SET NULL,
  vendor_name      text,
  estimated_cost   numeric(12,2) NOT NULL DEFAULT 0 CHECK (estimated_cost >= 0),
  actual_cost      numeric(12,2) NOT NULL DEFAULT 0 CHECK (actual_cost >= 0),
  due_date         date,
  resolution_notes text,
  resolved_at      timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE SEQUENCE IF NOT EXISTS ticket_number_seq START WITH 2001;

CREATE INDEX IF NOT EXISTS maintenance_tickets_asset_id_idx ON maintenance_tickets (asset_id);
CREATE INDEX IF NOT EXISTS maintenance_tickets_table_id_idx ON maintenance_tickets (table_id);
CREATE INDEX IF NOT EXISTS maintenance_tickets_reported_by_idx ON maintenance_tickets (reported_by);
CREATE INDEX IF NOT EXISTS maintenance_tickets_assigned_to_idx ON maintenance_tickets (assigned_to);
CREATE INDEX IF NOT EXISTS maintenance_tickets_status_priority_idx ON maintenance_tickets (status, priority);
CREATE INDEX IF NOT EXISTS maintenance_tickets_created_at_idx ON maintenance_tickets (created_at DESC);

CREATE TABLE IF NOT EXISTS maintenance_schedules (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  asset_id         bigint NOT NULL REFERENCES equipment_assets(id) ON DELETE CASCADE,
  title            text NOT NULL,
  checklist        text,
  frequency_days   integer NOT NULL CHECK (frequency_days > 0),
  last_done_date   date,
  next_due_date    date NOT NULL,
  assigned_to      bigint REFERENCES users(id) ON DELETE SET NULL,
  is_active        boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS maintenance_schedules_asset_id_idx ON maintenance_schedules (asset_id);
CREATE INDEX IF NOT EXISTS maintenance_schedules_assigned_to_idx ON maintenance_schedules (assigned_to);
CREATE INDEX IF NOT EXISTS maintenance_schedules_due_idx ON maintenance_schedules (next_due_date) WHERE is_active = true;

-- -----------------------------------------------------------------------------
-- 9. Audit Logs
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_logs (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     bigint REFERENCES users(id) ON DELETE SET NULL,
  action      text NOT NULL,
  entity_type text NOT NULL,
  entity_id   text,
  details     jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audit_logs_user_id_idx ON audit_logs (user_id);
CREATE INDEX IF NOT EXISTS audit_logs_entity_idx ON audit_logs (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS audit_logs_created_at_idx ON audit_logs (created_at DESC);

-- -----------------------------------------------------------------------------
-- 10. updated_at Trigger Helper
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'restaurant_settings',
    'users',
    'dining_tables',
    'menu_items',
    'inventory_items',
    'orders',
    'kot_tickets',
    'order_items',
    'invoices',
    'equipment_assets',
    'maintenance_tickets',
    'maintenance_schedules'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_trigger
      WHERE tgname = format('%s_set_updated_at', tbl)
        AND tgrelid = tbl::regclass
    ) THEN
      EXECUTE format(
        'CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()',
        tbl || '_set_updated_at',
        tbl
      );
    END IF;
  END LOOP;
END $$;

COMMIT;
