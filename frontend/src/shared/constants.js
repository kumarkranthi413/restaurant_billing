export const ROLE_LABELS = {
  admin: 'Admin',
  cashier: 'Cashier',
  waiter: 'Waiter',
  kitchen: 'Kitchen',
  maintenance: 'Maintenance',
};

export const ROLE_HOME = {
  admin: '/admin',
  cashier: '/pos',
  waiter: '/pos',
  kitchen: '/kitchen',
  maintenance: '/admin?tab=maintenance',
};

export const ROLE_BADGE_STYLES = {
  admin: 'bg-violet-100 text-violet-700',
  cashier: 'bg-emerald-100 text-emerald-700',
  waiter: 'bg-sky-100 text-sky-700',
  kitchen: 'bg-amber-100 text-amber-800',
  maintenance: 'bg-slate-200 text-slate-700',
};

export const TABLE_STATUS_META = {
  available: { label: 'Available', bg: 'bg-emerald-50 border-emerald-200 text-emerald-800', dot: 'bg-emerald-500' },
  occupied: { label: 'Occupied', bg: 'bg-amber-50 border-amber-300 text-amber-900', dot: 'bg-amber-500' },
  reserved: { label: 'Reserved', bg: 'bg-sky-50 border-sky-200 text-sky-800', dot: 'bg-sky-500' },
  billing: { label: 'Billing', bg: 'bg-violet-50 border-violet-300 text-violet-900', dot: 'bg-violet-500' },
  cleaning: { label: 'Cleaning', bg: 'bg-stone-100 border-stone-300 text-stone-700', dot: 'bg-stone-400' },
  maintenance: { label: 'Maint.', bg: 'bg-rose-50 border-rose-300 text-rose-800', dot: 'bg-rose-500' },
};

export const ORDER_STATUS_BADGE = {
  open: 'bg-stone-100 text-stone-700',
  sent: 'bg-sky-100 text-sky-700',
  preparing: 'bg-amber-100 text-amber-800',
  ready: 'bg-emerald-100 text-emerald-700',
  served: 'bg-teal-100 text-teal-700',
  billed: 'bg-violet-100 text-violet-700',
  paid: 'bg-emerald-600 text-white',
  cancelled: 'bg-rose-100 text-rose-700',
};

export const PRIORITY_BADGE = {
  low: 'bg-stone-100 text-stone-600',
  medium: 'bg-sky-100 text-sky-700',
  high: 'bg-amber-100 text-amber-800',
  critical: 'bg-rose-100 text-rose-700',
};

export const TICKET_STATUS_BADGE = {
  open: 'bg-rose-100 text-rose-700',
  in_progress: 'bg-amber-100 text-amber-800',
  on_hold: 'bg-stone-200 text-stone-700',
  resolved: 'bg-emerald-100 text-emerald-700',
  closed: 'bg-stone-100 text-stone-500',
};

export const ASSET_STATUS_BADGE = {
  operational: 'bg-emerald-100 text-emerald-700',
  needs_attention: 'bg-amber-100 text-amber-800',
  under_maintenance: 'bg-sky-100 text-sky-700',
  out_of_service: 'bg-rose-100 text-rose-700',
};

export const STATIONS = ['Hot Kitchen', 'Tandoor', 'Bar', 'Dessert', 'Salad'];
export const PAYMENT_METHODS = [
  { id: 'cash', label: 'Cash' },
  { id: 'card', label: 'Card' },
  { id: 'upi', label: 'UPI' },
  { id: 'wallet', label: 'Wallet' },
];
