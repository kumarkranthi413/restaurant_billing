import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  Flame,
  Receipt,
  CreditCard,
  Banknote,
  Smartphone,
  Wallet,
  RefreshCw,
  ShoppingBag,
  Users,
  Wrench,
  Percent,
  CheckCircle2,
  Clock,
  ArrowRightLeft,
  UtensilsCrossed,
  FileText,
  XCircle,
  MessageSquare,
  Edit3,
} from 'lucide-react';
import Layout from '../../shared/Layout';
import Modal from '../../shared/Modal';
import ReceiptModal from './ReceiptModal';
import api, { getErrorMessage } from '../../shared/api';
import { useAuth } from '../../shared/AuthContext';
import { useToast } from '../../shared/ToastContext';
import { formatCurrency, formatDateTime, elapsedMinutes, titleCase } from '../../shared/format';
import { TABLE_STATUS_META, ORDER_STATUS_BADGE, PAYMENT_METHODS } from '../../shared/constants';

export default function PosPage() {
  const { hasRole, currency, settings } = useAuth();
  const { showToast } = useToast();
  const canBill = hasRole('admin', 'cashier');

  const [view, setView] = useState('floor'); // 'floor' | 'order' | 'bills'
  const [tables, setTables] = useState([]);
  const [tableSummary, setTableSummary] = useState({});
  const [categories, setCategories] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [openOrders, setOpenOrders] = useState([]);
  const [recentInvoices, setRecentInvoices] = useState([]);
  const [loading, setLoading] = useState(true);

  // Menu filters
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [vegFilter, setVegFilter] = useState('all'); // 'all' | 'veg' | 'nonveg'
  const [searchTerm, setSearchTerm] = useState('');

  // Active order workspace
  const [activeOrder, setActiveOrder] = useState(null);
  const [selectedTable, setSelectedTable] = useState(null);
  const [orderDraftType, setOrderDraftType] = useState('dine_in');
  const [guestCount, setGuestCount] = useState(2);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [draftCart, setDraftCart] = useState([]); // unsaved items before order exists
  const [busy, setBusy] = useState(false);

  // Modals
  const [editOrderModalOpen, setEditOrderModalOpen] = useState(false);
  const [editOrderForm, setEditOrderForm] = useState({ guest_count: 1, customer_name: '', customer_phone: '', notes: '' });
  const [itemNoteModal, setItemNoteModal] = useState(null); // { mode: 'draft' | 'order', item, note }
  const [discountModalOpen, setDiscountModalOpen] = useState(false);
  const [discountType, setDiscountType] = useState('percent');
  const [discountValue, setDiscountValue] = useState('10');
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [activeInvoice, setActiveInvoice] = useState(null);
  const [receiptInvoice, setReceiptInvoice] = useState(null);
  const [paymentRows, setPaymentRows] = useState([{ method: 'upi', amount: '', reference_no: '' }]);
  const [markCleaning, setMarkCleaning] = useState(true);
  const [issueModalOpen, setIssueModalOpen] = useState(false);
  const [issueForm, setIssueForm] = useState({ title: '', description: '', priority: 'medium', table_id: '' });
  const [transferModalOpen, setTransferModalOpen] = useState(false);

  const loadData = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const requests = [
        api.get('/tables'),
        api.get('/menu'),
        api.get('/orders?active_only=true'),
      ];
      if (canBill) requests.push(api.get('/invoices?limit=30'));

      const results = await Promise.all(requests);
      setTables(results[0].data.tables);
      setTableSummary(results[0].data.summary);
      setCategories(results[1].data.categories);
      setMenuItems(results[1].data.items);
      setOpenOrders(results[2].data.orders);
      if (canBill && results[3]) {
        setRecentInvoices(results[3].data.invoices);
      }
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load POS data.'), 'error');
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [canBill, showToast]);

  useEffect(() => {
    loadData();
    const timer = setInterval(() => loadData(true), 20000);
    return () => clearInterval(timer);
  }, [loadData]);

  const refreshActiveOrder = async (orderId) => {
    const { data } = await api.get(`/orders/${orderId}`);
    setActiveOrder(data.order);
    return data.order;
  };

  const handleSelectTable = async (table) => {
    setSelectedTable(table);
    setOrderDraftType('dine_in');
    setDraftCart([]);
    setCustomerName('');
    setCustomerPhone('');
    setOrderNotes('');
    setGuestCount(Math.min(2, table.capacity));

    if (table.active_order_id) {
      try {
        await refreshActiveOrder(table.active_order_id);
        setView('order');
      } catch (err) {
        showToast(getErrorMessage(err), 'error');
      }
    } else if (table.status === 'maintenance') {
      showToast(`${table.table_code} is under maintenance and cannot take orders.`, 'error');
    } else {
      setActiveOrder(null);
      setView('order');
    }
  };

  const handleStartTakeaway = () => {
    setSelectedTable(null);
    setActiveOrder(null);
    setDraftCart([]);
    setOrderDraftType('takeaway');
    setCustomerName('');
    setCustomerPhone('');
    setOrderNotes('');
    setGuestCount(1);
    setView('order');
  };

  const handleOpenExistingOrder = async (orderId) => {
    try {
      const ord = await refreshActiveOrder(orderId);
      setSelectedTable(ord.table_id ? tables.find((t) => Number(t.id) === Number(ord.table_id)) || null : null);
      setDraftCart([]);
      setView('order');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const filteredMenu = useMemo(() => {
    return menuItems.filter((item) => {
      if (selectedCategory !== 'all' && String(item.category_id) !== String(selectedCategory)) return false;
      if (vegFilter === 'veg' && !item.is_veg) return false;
      if (vegFilter === 'nonveg' && item.is_veg) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        if (!item.name.toLowerCase().includes(q) && !(item.description || '').toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [menuItems, selectedCategory, vegFilter, searchTerm]);

  const sections = useMemo(() => {
    const map = new Map();
    for (const t of tables) {
      if (!map.has(t.section)) map.set(t.section, []);
      map.get(t.section).push(t);
    }
    return [...map.entries()];
  }, [tables]);

  const addItemToOrder = async (menuItem) => {
    if (!menuItem.is_available) {
      showToast(`${menuItem.name} is currently unavailable (86'd).`, 'info');
      return;
    }

    if (!activeOrder) {
      setDraftCart((prev) => {
        const existing = prev.find((p) => p.menu_item_id === menuItem.id);
        if (existing) {
          return prev.map((p) =>
            p.menu_item_id === menuItem.id ? { ...p, quantity: p.quantity + 1 } : p
          );
        }
        return [...prev, { menu_item_id: menuItem.id, name: menuItem.name, price: Number(menuItem.price), is_veg: menuItem.is_veg, quantity: 1, notes: '' }];
      });
      return;
    }

    // Add directly to existing active order (if pending item exists, increment it)
    const pendingMatch = (activeOrder.items || []).find(
      (i) => Number(i.menu_item_id) === Number(menuItem.id) && i.status === 'pending'
    );
    setBusy(true);
    try {
      if (pendingMatch) {
        const { data } = await api.patch(`/orders/${activeOrder.id}/items/${pendingMatch.id}`, {
          quantity: pendingMatch.quantity + 1,
        });
        setActiveOrder(data.order);
      } else {
        const { data } = await api.post(`/orders/${activeOrder.id}/items`, {
          items: [{ menu_item_id: menuItem.id, quantity: 1 }],
        });
        setActiveOrder(data.order);
      }
      loadData(true);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const updateDraftQty = (menuItemId, delta) => {
    setDraftCart((prev) =>
      prev
        .map((item) => (item.menu_item_id === menuItemId ? { ...item, quantity: item.quantity + delta } : item))
        .filter((item) => item.quantity > 0)
    );
  };

  const updateOrderItemQty = async (item, delta) => {
    if (!activeOrder) return;
    setBusy(true);
    try {
      if (item.status === 'pending' && item.quantity + delta <= 0) {
        const { data } = await api.delete(`/orders/${activeOrder.id}/items/${item.id}`);
        setActiveOrder(data.order);
      } else if (item.quantity + delta > 0) {
        const { data } = await api.patch(`/orders/${activeOrder.id}/items/${item.id}`, {
          quantity: item.quantity + delta,
        });
        setActiveOrder(data.order);
      }
      loadData(true);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleVoidItem = async (item) => {
    if (!activeOrder) return;
    setBusy(true);
    try {
      if (item.status === 'pending') {
        const { data } = await api.delete(`/orders/${activeOrder.id}/items/${item.id}`);
        setActiveOrder(data.order);
        showToast(`Removed ${item.item_name}.`);
      } else {
        const { data } = await api.patch(`/orders/${activeOrder.id}/items/${item.id}`, {
          void_item: true,
          void_reason: 'Guest cancelled item',
        });
        setActiveOrder(data.order);
        showToast(`Voided ${item.item_name}.`);
      }
      loadData(true);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateOrder = async (fireKot = true) => {
    if (!draftCart.length) {
      showToast('Add at least one menu item first.', 'info');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        order_type: orderDraftType,
        table_id: orderDraftType === 'dine_in' ? selectedTable?.id : null,
        guest_count: guestCount,
        customer_name: customerName || null,
        customer_phone: customerPhone || null,
        notes: orderNotes.trim() || null,
        items: draftCart.map((c) => ({ menu_item_id: c.menu_item_id, quantity: c.quantity, notes: c.notes?.trim() || null })),
        fire_kot: fireKot,
      };
      const { data } = await api.post('/orders', payload);
      setActiveOrder(data.order);
      setDraftCart([]);
      setOrderNotes('');
      showToast(
        fireKot
          ? `Order ${data.order.order_number} created & KOT sent to kitchen!`
          : `Order ${data.order.order_number} saved.`
      );
      loadData(true);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const openEditOrderModal = () => {
    if (!activeOrder) return;
    setEditOrderForm({
      guest_count: activeOrder.guest_count || 1,
      customer_name: activeOrder.customer_name || '',
      customer_phone: activeOrder.customer_phone || '',
      notes: activeOrder.notes || '',
    });
    setEditOrderModalOpen(true);
  };

  const handleSaveOrderDetails = async (e) => {
    e.preventDefault();
    if (!activeOrder) return;
    setBusy(true);
    try {
      const { data } = await api.patch(`/orders/${activeOrder.id}`, {
        guest_count: Number(editOrderForm.guest_count) || 1,
        customer_name: editOrderForm.customer_name.trim() || null,
        customer_phone: editOrderForm.customer_phone.trim() || null,
        notes: editOrderForm.notes.trim() || null,
      });
      setActiveOrder(data.order);
      setEditOrderModalOpen(false);
      showToast('Order details updated.');
      loadData(true);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveItemNote = async (e) => {
    e.preventDefault();
    if (!itemNoteModal) return;
    const cleanNote = itemNoteModal.note.trim();

    if (itemNoteModal.mode === 'draft') {
      setDraftCart((prev) =>
        prev.map((i) =>
          i.menu_item_id === itemNoteModal.item.menu_item_id ? { ...i, notes: cleanNote } : i
        )
      );
      setItemNoteModal(null);
      return;
    }

    if (!activeOrder) return;
    setBusy(true);
    try {
      const { data } = await api.patch(`/orders/${activeOrder.id}/items/${itemNoteModal.item.id}`, {
        notes: cleanNote || null,
      });
      setActiveOrder(data.order);
      setItemNoteModal(null);
      showToast(cleanNote ? 'Item instructions saved.' : 'Item instructions cleared.');
      loadData(true);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleFireKot = async (priority = 'normal') => {
    if (!activeOrder) return;
    setBusy(true);
    try {
      const { data } = await api.post(`/orders/${activeOrder.id}/kot`, {
        priority,
        notes: activeOrder.notes || null,
      });
      setActiveOrder(data.order);
      const numbers = data.kots.map((k) => k.kot_number).join(', ');
      showToast(`Fired ${numbers} to kitchen!`);
      loadData(true);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyDiscount = async (e) => {
    e.preventDefault();
    if (!activeOrder) return;
    setBusy(true);
    try {
      const { data } = await api.patch(`/orders/${activeOrder.id}/discount`, {
        discount_type: Number(discountValue) > 0 ? discountType : null,
        discount_value: Number(discountValue) || 0,
      });
      setActiveOrder(data.order);
      setDiscountModalOpen(false);
      showToast('Discount updated.');
      loadData(true);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenBilling = async () => {
    if (!activeOrder) return;
    setBusy(true);
    try {
      const { data } = await api.post('/invoices/generate', {
        order_id: activeOrder.id,
        customer_name: activeOrder.customer_name || customerName || null,
        customer_phone: activeOrder.customer_phone || customerPhone || null,
      });
      const inv = data.invoice;
      setActiveInvoice(inv);
      const remaining = Math.max(0, Number(inv.grand_total) - Number(inv.paid_amount));
      setPaymentRows([{ method: 'upi', amount: remaining.toFixed(2), reference_no: '' }]);
      setPayModalOpen(true);
      await refreshActiveOrder(activeOrder.id);
      loadData(true);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSettlePayment = async (e) => {
    e.preventDefault();
    if (!activeInvoice) return;
    const cleaned = paymentRows
      .filter((r) => Number(r.amount) > 0)
      .map((r) => ({ method: r.method, amount: Number(r.amount), reference_no: r.reference_no || null }));

    if (!cleaned.length) {
      showToast('Enter a valid payment amount.', 'error');
      return;
    }

    setBusy(true);
    try {
      const { data } = await api.post(`/invoices/${activeInvoice.id}/payments`, {
        payments: cleaned,
        mark_cleaning: markCleaning,
      });
      setPayModalOpen(false);
      setReceiptInvoice(data.invoice);
      showToast(
        data.invoice.status === 'paid'
          ? `Invoice ${data.invoice.invoice_number} settled!`
          : 'Partial payment recorded.'
      );
      if (data.invoice.status === 'paid') {
        setActiveOrder(null);
        setSelectedTable(null);
        setView('floor');
      }
      loadData(true);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleTableStatusQuick = async (table, status) => {
    try {
      await api.patch(`/tables/${table.id}/status`, { status });
      showToast(`${table.table_code} marked ${titleCase(status)}.`);
      loadData(true);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleTransferTable = async (targetTableId) => {
    if (!activeOrder) return;
    try {
      const { data } = await api.post(`/orders/${activeOrder.id}/transfer-table`, { target_table_id: targetTableId });
      setActiveOrder(data.order);
      setSelectedTable(tables.find((t) => Number(t.id) === Number(targetTableId)) || null);
      setTransferModalOpen(false);
      showToast(`Order moved to ${data.order.table_code}.`);
      loadData(true);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleCancelOrder = async () => {
    if (!activeOrder) return;
    if (!window.confirm(`Cancel order ${activeOrder.order_number}?`)) return;
    try {
      await api.patch(`/orders/${activeOrder.id}/status`, { status: 'cancelled' });
      showToast(`Order ${activeOrder.order_number} cancelled.`);
      setActiveOrder(null);
      setSelectedTable(null);
      setView('floor');
      loadData(true);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleReportIssue = async (e) => {
    e.preventDefault();
    try {
      await api.post('/admin/maintenance/tickets', {
        title: issueForm.title,
        description: issueForm.description,
        priority: issueForm.priority,
        table_id: issueForm.table_id ? Number(issueForm.table_id) : null,
        location: issueForm.table_id
          ? `Table ${tables.find((t) => String(t.id) === String(issueForm.table_id))?.table_code || ''}`
          : 'Dining Floor / POS',
      });
      setIssueModalOpen(false);
      setIssueForm({ title: '', description: '', priority: 'medium', table_id: '' });
      showToast('Maintenance ticket submitted!');
      loadData(true);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const draftSubtotal = draftCart.reduce((s, i) => s + i.price * i.quantity, 0);
  const taxPct = Number(settings?.tax_rate_percent || 5);
  const pendingItemsCount = activeOrder
    ? (activeOrder.items || []).filter((i) => i.status === 'pending').length
    : draftCart.length;

  const rightControls = (
    <button
      onClick={() => setIssueModalOpen(true)}
      className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100"
    >
      <Wrench className="h-3.5 w-3.5" />
      Report Issue
    </button>
  );

  return (
    <Layout rightSlot={rightControls}>
      {/* POS sub-navigation bar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 rounded-xl border border-surface-border bg-white p-1 shadow-sm">
          <button
            onClick={() => setView('floor')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              view === 'floor' ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100'
            }`}
          >
            <UtensilsCrossed className="h-3.5 w-3.5" />
            Floor Plan ({tables.length})
          </button>
          <button
            onClick={() => setView('order')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              view === 'order' ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100'
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            {activeOrder ? `Order ${activeOrder.order_number}` : selectedTable ? `${selectedTable.table_code} New` : 'Order Pad'}
          </button>
          <button
            onClick={() => setView('bills')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              view === 'bills' ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            Open Orders ({openOrders.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={handleStartTakeaway} className="btn-secondary py-2 px-3 text-xs">
            <ShoppingBag className="h-3.5 w-3.5 text-brand-600" />
            New Takeaway
          </button>
          <button onClick={() => loadData(false)} className="btn-secondary py-2 px-2.5 text-xs" title="Refresh">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* ========================= FLOOR PLAN VIEW ========================= */}
      {view === 'floor' && (
        <div className="space-y-5">
          {/* Status Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {Object.entries(TABLE_STATUS_META).map(([status, meta]) => (
              <div key={status} className="card flex items-center justify-between px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${meta.dot}`} />
                  <span className="text-xs font-semibold text-stone-600">{meta.label}</span>
                </div>
                <span className="text-lg font-bold text-stone-900">{tableSummary[status] || 0}</span>
              </div>
            ))}
          </div>

          {sections.map(([sectionName, sectionTables]) => (
            <div key={sectionName} className="space-y-2.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-stone-500">{sectionName}</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-3">
                {sectionTables.map((t) => {
                  const meta = TABLE_STATUS_META[t.status] || TABLE_STATUS_META.available;
                  return (
                    <div
                      key={t.id}
                      onClick={() => handleSelectTable(t)}
                      className={`group cursor-pointer rounded-2xl border p-3.5 transition hover:shadow-md ${meta.bg}`}
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="text-lg font-bold leading-none">{t.table_code}</div>
                          <div className="mt-1 text-[11px] font-medium opacity-80">{t.display_name}</div>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-bold">
                          <Users className="h-2.5 w-2.5" />
                          {t.capacity}
                        </span>
                      </div>

                      <div className="mt-3 min-h-[38px] text-xs">
                        {t.active_order_id ? (
                          <>
                            <div className="font-bold">{formatCurrency(t.active_order_total, currency)}</div>
                            <div className="flex items-center justify-between text-[11px] opacity-80">
                              <span>{t.active_item_count} items</span>
                              <span>{elapsedMinutes(t.active_order_created_at)}m</span>
                            </div>
                          </>
                        ) : (
                          <div className="flex items-center justify-between pt-2">
                            <span className="text-[11px] font-semibold uppercase tracking-wide opacity-80">
                              {meta.label}
                            </span>
                            {t.status === 'cleaning' && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleTableStatusQuick(t, 'available');
                                }}
                                className="rounded-lg bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-700 shadow-sm hover:bg-emerald-50"
                              >
                                Clear
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {t.open_ticket_count > 0 && (
                        <div className="mt-2 inline-flex items-center gap-1 rounded-md bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          <Wrench className="h-2.5 w-2.5" />
                          {t.open_ticket_count} issue
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ========================= ORDER PAD VIEW ========================= */}
      {view === 'order' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left: Menu catalog */}
          <div className="lg:col-span-7 xl:col-span-8 space-y-3">
            <div className="card p-3 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="h-4 w-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    className="input-field pl-9 py-2"
                    placeholder="Search dishes, drinks, desserts..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
                <div className="flex rounded-xl border border-surface-border bg-surface-muted p-0.5 text-xs font-semibold">
                  {[
                    ['all', 'All'],
                    ['veg', 'Veg'],
                    ['nonveg', 'Non-Veg'],
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      onClick={() => setVegFilter(id)}
                      className={`rounded-lg px-2.5 py-1.5 transition ${
                        vegFilter === id ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex gap-1.5 overflow-x-auto pb-1">
                <button
                  onClick={() => setSelectedCategory('all')}
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
                    selectedCategory === 'all'
                      ? 'bg-brand-600 text-white'
                      : 'bg-surface-muted text-stone-600 hover:bg-stone-200'
                  }`}
                >
                  All Categories
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => setSelectedCategory(String(cat.id))}
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
                      String(selectedCategory) === String(cat.id)
                        ? 'bg-brand-600 text-white'
                        : 'bg-surface-muted text-stone-600 hover:bg-stone-200'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {filteredMenu.map((item) => (
                <button
                  key={item.id}
                  disabled={busy || !item.is_available}
                  onClick={() => addItemToOrder(item)}
                  className={`card flex flex-col justify-between p-3.5 text-left transition ${
                    item.is_available
                      ? 'hover:border-brand-300 hover:shadow-md active:scale-[0.99]'
                      : 'opacity-55 cursor-not-allowed bg-stone-50'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-sm text-stone-900 leading-snug">{item.name}</span>
                      <span
                        className={`mt-1 h-3 w-3 shrink-0 rounded-sm border flex items-center justify-center ${
                          item.is_veg ? 'border-emerald-600' : 'border-rose-600'
                        }`}
                        title={item.is_veg ? 'Vegetarian' : 'Non-Vegetarian'}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${item.is_veg ? 'bg-emerald-600' : 'bg-rose-600'}`} />
                      </span>
                    </div>
                    {item.description && (
                      <p className="mt-1 text-[11px] text-stone-500 line-clamp-2">{item.description}</p>
                    )}
                  </div>
                  <div className="mt-3 flex items-center justify-between">
                    <span className="text-sm font-bold text-stone-900">{formatCurrency(item.price, currency)}</span>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-md bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-500">
                        {item.station}
                      </span>
                      {!item.is_available && (
                        <span className="rounded-md bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                          86
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              ))}
              {!filteredMenu.length && (
                <div className="col-span-full card p-8 text-center text-sm text-stone-500">
                  No menu items match your filter.
                </div>
              )}
            </div>
          </div>

          {/* Right: Active Ticket / Bill Panel */}
          <div className="lg:col-span-5 xl:col-span-4 lg:sticky lg:top-20">
            <div className="card overflow-hidden">
              <div className="border-b border-surface-border bg-stone-900 px-4 py-3.5 text-white">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-bold">
                      {activeOrder
                        ? `${activeOrder.order_number} · ${activeOrder.table_code || titleCase(activeOrder.order_type)}`
                        : selectedTable
                        ? `New Order · ${selectedTable.table_code}`
                        : `New ${titleCase(orderDraftType)}`}
                    </div>
                    <div className="text-[11px] text-stone-400">
                      {activeOrder
                        ? `${activeOrder.guest_count} guest(s) · ${activeOrder.waiter_name || 'Staff'}`
                        : 'Select items from menu to build order'}
                    </div>
                  </div>
                  {activeOrder && (
                    <span className={`badge ${ORDER_STATUS_BADGE[activeOrder.status] || 'bg-stone-700 text-white'}`}>
                      {titleCase(activeOrder.status)}
                    </span>
                  )}
                </div>

                {activeOrder && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <button
                      onClick={openEditOrderModal}
                      className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-semibold text-stone-200 hover:bg-white/20"
                    >
                      <Edit3 className="h-3 w-3" />
                      Edit Details
                    </button>
                    {activeOrder.table_id && (
                      <button
                        onClick={() => setTransferModalOpen(true)}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-semibold text-stone-200 hover:bg-white/20"
                      >
                        <ArrowRightLeft className="h-3 w-3" />
                        Move Table
                      </button>
                    )}
                    {canBill && (
                      <button
                        onClick={handleCancelOrder}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/30"
                      >
                        <XCircle className="h-3 w-3" />
                        Cancel
                      </button>
                    )}
                  </div>
                )}
              </div>

              {activeOrder?.notes && (
                <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-[11px] font-medium text-amber-900 flex items-start gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600" />
                  <span className="flex-1">{activeOrder.notes}</span>
                </div>
              )}

              {/* Guest details for new orders */}
              {!activeOrder && (
                <div className="border-b border-surface-border bg-surface-muted/60 p-3 space-y-2">
                  <div className="grid grid-cols-3 gap-2">
                    <select
                      className="input-field py-1.5 text-xs"
                      value={orderDraftType}
                      onChange={(e) => setOrderDraftType(e.target.value)}
                    >
                      <option value="dine_in">Dine In</option>
                      <option value="takeaway">Takeaway</option>
                      <option value="delivery">Delivery</option>
                    </select>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      className="input-field py-1.5 text-xs"
                      placeholder="Guests"
                      value={guestCount}
                      onChange={(e) => setGuestCount(Number(e.target.value) || 1)}
                    />
                    <input
                      type="text"
                      className="input-field py-1.5 text-xs"
                      placeholder="Guest name"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                    />
                  </div>
                  {orderDraftType !== 'dine_in' && (
                    <input
                      type="text"
                      className="input-field py-1.5 text-xs"
                      placeholder="Phone number (optional)"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                    />
                  )}
                  <input
                    type="text"
                    className="input-field py-1.5 text-xs"
                    placeholder="Order note / kitchen instruction (optional)"
                    value={orderNotes}
                    onChange={(e) => setOrderNotes(e.target.value)}
                  />
                </div>
              )}

              {/* Order items list */}
              <div className="max-h-[340px] overflow-y-auto divide-y divide-stone-100 px-4">
                {!activeOrder && draftCart.length === 0 && (
                  <div className="py-12 text-center text-xs text-stone-400">
                    Tap any dish on the left to start the order.
                  </div>
                )}

                {!activeOrder &&
                  draftCart.map((item) => (
                    <div key={item.menu_item_id} className="flex items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-stone-900 truncate">{item.name}</div>
                        <div className="text-[11px] text-stone-500">{formatCurrency(item.price, currency)} each</div>
                        <button
                          type="button"
                          onClick={() => setItemNoteModal({ mode: 'draft', item, note: item.notes || '' })}
                          className={`mt-0.5 inline-flex items-center gap-1 text-[10px] font-medium hover:underline ${
                            item.notes ? 'text-brand-700' : 'text-stone-400 hover:text-stone-600'
                          }`}
                        >
                          <MessageSquare className="h-2.5 w-2.5" />
                          {item.notes ? item.notes : 'Add instruction'}
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => updateDraftQty(item.menu_item_id, -1)}
                          className="h-6 w-6 rounded-lg border border-surface-border flex items-center justify-center hover:bg-stone-100"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-5 text-center text-xs font-bold">{item.quantity}</span>
                        <button
                          onClick={() => updateDraftQty(item.menu_item_id, 1)}
                          className="h-6 w-6 rounded-lg border border-surface-border flex items-center justify-center hover:bg-stone-100"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                      <div className="w-16 text-right text-xs font-bold text-stone-900">
                        {formatCurrency(item.price * item.quantity, currency)}
                      </div>
                    </div>
                  ))}

                {activeOrder &&
                  (activeOrder.items || []).map((item) => {
                    const isVoided = item.status === 'voided';
                    return (
                      <div
                        key={item.id}
                        className={`flex items-center justify-between gap-2 py-2.5 ${isVoided ? 'opacity-45 line-through' : ''}`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-stone-900 truncate">{item.item_name}</span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                            <span className={`rounded px-1.5 py-0.5 font-semibold ${
                              item.status === 'pending'
                                ? 'bg-amber-100 text-amber-800'
                                : item.status === 'ready'
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-stone-100 text-stone-600'
                            }`}>
                              {item.status === 'pending' ? 'Unsent' : titleCase(item.status)}
                            </span>
                            {item.kot_number && <span className="text-stone-400">{item.kot_number}</span>}
                            {!isVoided && (
                              <button
                                type="button"
                                onClick={() => setItemNoteModal({ mode: 'order', item, note: item.notes || '' })}
                                className={`inline-flex items-center gap-1 font-medium hover:underline ${
                                  item.notes ? 'text-brand-700' : 'text-stone-400 hover:text-stone-600'
                                }`}
                              >
                                <MessageSquare className="h-2.5 w-2.5" />
                                {item.notes ? item.notes : 'Note'}
                              </button>
                            )}
                          </div>
                        </div>

                        {!isVoided && (
                          <div className="flex items-center gap-1">
                            {item.status === 'pending' ? (
                              <>
                                <button
                                  onClick={() => updateOrderItemQty(item, -1)}
                                  className="h-6 w-6 rounded-lg border border-surface-border flex items-center justify-center hover:bg-stone-100"
                                >
                                  <Minus className="h-3 w-3" />
                                </button>
                                <span className="w-5 text-center text-xs font-bold">{item.quantity}</span>
                                <button
                                  onClick={() => updateOrderItemQty(item, 1)}
                                  className="h-6 w-6 rounded-lg border border-surface-border flex items-center justify-center hover:bg-stone-100"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </>
                            ) : (
                              <span className="text-xs font-bold text-stone-700 px-1">×{item.quantity}</span>
                            )}
                            {(item.status === 'pending' || canBill) && (
                              <button
                                onClick={() => handleVoidItem(item)}
                                className="ml-1 text-stone-400 hover:text-rose-600"
                                title={item.status === 'pending' ? 'Remove item' : 'Void item'}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                        <div className="w-16 text-right text-xs font-bold text-stone-900">
                          {formatCurrency(item.line_total, currency)}
                        </div>
                      </div>
                    );
                  })}
              </div>

              {/* Totals summary */}
              <div className="border-t border-surface-border bg-surface-muted/40 px-4 py-3 space-y-1.5 text-xs">
                <div className="flex justify-between text-stone-600">
                  <span>Subtotal</span>
                  <span>{formatCurrency(activeOrder ? activeOrder.subtotal : draftSubtotal, currency)}</span>
                </div>
                {activeOrder && Number(activeOrder.discount_amount) > 0 && (
                  <div className="flex justify-between text-emerald-700 font-medium">
                    <span>Discount</span>
                    <span>-{formatCurrency(activeOrder.discount_amount, currency)}</span>
                  </div>
                )}
                <div className="flex justify-between text-stone-600">
                  <span>GST ({taxPct}%)</span>
                  <span>
                    {formatCurrency(
                      activeOrder ? activeOrder.tax_amount : (draftSubtotal * taxPct) / 100,
                      currency
                    )}
                  </span>
                </div>
                {activeOrder && Number(activeOrder.service_charge) > 0 && (
                  <div className="flex justify-between text-stone-600">
                    <span>Service Charge</span>
                    <span>{formatCurrency(activeOrder.service_charge, currency)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-stone-200 pt-2 text-base font-bold text-stone-900">
                  <span>Total</span>
                  <span>
                    {formatCurrency(
                      activeOrder ? activeOrder.total_amount : Math.round(draftSubtotal * (1 + taxPct / 100)),
                      currency
                    )}
                  </span>
                </div>
              </div>

              {/* Action buttons */}
              <div className="border-t border-surface-border p-3 space-y-2 bg-white">
                {!activeOrder ? (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      disabled={busy || draftCart.length === 0}
                      onClick={() => handleCreateOrder(true)}
                      className="btn-primary text-xs py-2.5"
                    >
                      <Flame className="h-4 w-4" />
                      Place &amp; Fire KOT
                    </button>
                    <button
                      disabled={busy || draftCart.length === 0}
                      onClick={() => handleCreateOrder(false)}
                      className="btn-secondary text-xs py-2.5"
                    >
                      Save Draft
                    </button>
                  </div>
                ) : (
                  <>
                    {pendingItemsCount > 0 && (
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          disabled={busy}
                          onClick={() => handleFireKot('normal')}
                          className="btn-primary col-span-2 text-xs py-2.5"
                        >
                          <Flame className="h-4 w-4" />
                          Fire KOT ({pendingItemsCount} new)
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => handleFireKot('rush')}
                          className="btn-danger text-xs py-2.5"
                        >
                          Rush
                        </button>
                      </div>
                    )}
                    {canBill && (
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          disabled={busy}
                          onClick={() => {
                            setDiscountType(activeOrder.discount_type || 'percent');
                            setDiscountValue(String(activeOrder.discount_value || '0'));
                            setDiscountModalOpen(true);
                          }}
                          className="btn-secondary text-xs py-2.5"
                        >
                          <Percent className="h-3.5 w-3.5" />
                          Discount
                        </button>
                        <button
                          disabled={busy}
                          onClick={handleOpenBilling}
                          className="col-span-2 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <Receipt className="h-4 w-4" />
                          Generate Bill &amp; Collect
                        </button>
                      </div>
                    )}
                    {!canBill && pendingItemsCount === 0 && (
                      <div className="rounded-xl bg-stone-50 px-3 py-2 text-center text-[11px] font-medium text-stone-500">
                        Sent to kitchen. Ask Cashier to settle invoice when ready.
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================= OPEN ORDERS & INVOICES VIEW ========================= */}
      {view === 'bills' && (
        <div className="space-y-5">
          <div className="card overflow-hidden">
            <div className="border-b border-surface-border px-5 py-3.5 flex items-center justify-between">
              <h3 className="text-sm font-bold text-stone-900">Active Orders</h3>
              <span className="text-xs text-stone-500">{openOrders.length} open</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-muted/60 text-stone-500 uppercase tracking-wide">
                  <tr>
                    <th className="px-4 py-2.5">Order</th>
                    <th className="px-4 py-2.5">Table / Type</th>
                    <th className="px-4 py-2.5">Waiter</th>
                    <th className="px-4 py-2.5">Items</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Elapsed</th>
                    <th className="px-4 py-2.5 text-right">Amount</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {openOrders.map((ord) => (
                    <tr key={ord.id} className="hover:bg-stone-50/70">
                      <td className="px-4 py-3 font-bold text-stone-900">{ord.order_number}</td>
                      <td className="px-4 py-3">{ord.table_code || titleCase(ord.order_type)}</td>
                      <td className="px-4 py-3 text-stone-600">{ord.waiter_name || '—'}</td>
                      <td className="px-4 py-3">{ord.item_count}</td>
                      <td className="px-4 py-3">
                        <span className={`badge ${ORDER_STATUS_BADGE[ord.status] || 'bg-stone-100 text-stone-700'}`}>
                          {titleCase(ord.status)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-stone-500">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" /> {elapsedMinutes(ord.created_at)}m
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-bold">{formatCurrency(ord.total_amount, currency)}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => handleOpenExistingOrder(ord.id)}
                          className="btn-secondary py-1.5 px-3 text-xs"
                        >
                          Open
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!openOrders.length && (
                    <tr>
                      <td colSpan="8" className="px-4 py-10 text-center text-stone-400">
                        No open orders right now.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {canBill && (
            <div className="card overflow-hidden">
              <div className="border-b border-surface-border px-5 py-3.5">
                <h3 className="text-sm font-bold text-stone-900">Recent Invoices</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-muted/60 text-stone-500 uppercase tracking-wide">
                    <tr>
                      <th className="px-4 py-2.5">Invoice #</th>
                      <th className="px-4 py-2.5">Order</th>
                      <th className="px-4 py-2.5">Guest</th>
                      <th className="px-4 py-2.5">Issued</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Total</th>
                      <th className="px-4 py-2.5 text-right">Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {recentInvoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-stone-50/70">
                        <td className="px-4 py-3 font-bold text-stone-900">{inv.invoice_number}</td>
                        <td className="px-4 py-3">{inv.order_number} {inv.table_code ? `(${inv.table_code})` : ''}</td>
                        <td className="px-4 py-3 text-stone-600">{inv.customer_name || 'Walk-in'}</td>
                        <td className="px-4 py-3 text-stone-500">{formatDateTime(inv.issued_at)}</td>
                        <td className="px-4 py-3">
                          <span className={`badge ${
                            inv.status === 'paid'
                              ? 'bg-emerald-100 text-emerald-700'
                              : inv.status === 'partial'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-violet-100 text-violet-700'
                          }`}>
                            {titleCase(inv.status)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-bold">{formatCurrency(inv.grand_total, currency)}</td>
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={async () => {
                              const { data } = await api.get(`/invoices/${inv.id}`);
                              setReceiptInvoice(data.invoice);
                            }}
                            className="btn-secondary py-1.5 px-3 text-xs"
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    ))}
                    {!recentInvoices.length && (
                      <tr>
                        <td colSpan="7" className="px-4 py-10 text-center text-stone-400">
                          No invoices generated yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================= MODALS ========================= */}
      <Modal
        open={editOrderModalOpen}
        onClose={() => setEditOrderModalOpen(false)}
        title="Edit Order Details"
        subtitle={activeOrder ? `${activeOrder.order_number} · ${activeOrder.table_code || titleCase(activeOrder.order_type)}` : ''}
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleSaveOrderDetails} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-semibold text-stone-600">Guest Count</label>
            <input
              type="number"
              min="1"
              max="100"
              required
              className="input-field"
              value={editOrderForm.guest_count}
              onChange={(e) => setEditOrderForm({ ...editOrderForm, guest_count: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-stone-600">Customer Name</label>
            <input
              type="text"
              className="input-field"
              placeholder="Optional"
              value={editOrderForm.customer_name}
              onChange={(e) => setEditOrderForm({ ...editOrderForm, customer_name: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-stone-600">Customer Phone</label>
            <input
              type="text"
              className="input-field"
              placeholder="Optional"
              value={editOrderForm.customer_phone}
              onChange={(e) => setEditOrderForm({ ...editOrderForm, customer_phone: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-stone-600">Order Notes / Kitchen Instructions</label>
            <textarea
              rows={3}
              className="input-field"
              placeholder="Allergies, pacing, birthday note, etc."
              value={editOrderForm.notes}
              onChange={(e) => setEditOrderForm({ ...editOrderForm, notes: e.target.value })}
            />
          </div>
          <div className="flex gap-2 pt-1">
            <button type="submit" disabled={busy} className="btn-primary flex-1">
              Save Changes
            </button>
            <button type="button" onClick={() => setEditOrderModalOpen(false)} className="btn-secondary">
              Cancel
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(itemNoteModal)}
        onClose={() => setItemNoteModal(null)}
        title="Special Instructions"
        subtitle={itemNoteModal ? (itemNoteModal.item.name || itemNoteModal.item.item_name) : ''}
        maxWidth="max-w-sm"
      >
        {itemNoteModal && (
          <form onSubmit={handleSaveItemNote} className="space-y-3 text-xs">
            <textarea
              rows={3}
              autoFocus
              className="input-field"
              placeholder="e.g., Less spicy, no onion/garlic, extra crispy..."
              value={itemNoteModal.note}
              onChange={(e) => setItemNoteModal({ ...itemNoteModal, note: e.target.value })}
            />
            <div className="flex flex-wrap gap-1.5">
              {['Less spicy', 'No onion/garlic', 'Extra crispy', 'Jain prep', 'No ice', 'Serve first'].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() =>
                    setItemNoteModal((prev) => ({
                      ...prev,
                      note: prev.note.trim() ? `${prev.note.trim()}, ${chip}` : chip,
                    }))
                  }
                  className="rounded-full border border-surface-border bg-surface-muted px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-200"
                >
                  + {chip}
                </button>
              ))}
            </div>
            <div className="flex gap-2 pt-1">
              <button type="submit" disabled={busy} className="btn-primary flex-1">
                Save Note
              </button>
              {itemNoteModal.note && (
                <button
                  type="button"
                  onClick={() => setItemNoteModal({ ...itemNoteModal, note: '' })}
                  className="btn-secondary"
                >
                  Clear
                </button>
              )}
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={discountModalOpen}
        onClose={() => setDiscountModalOpen(false)}
        title="Apply Discount"
        subtitle={`Order ${activeOrder?.order_number || ''}`}
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleApplyDiscount} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {['percent', 'fixed'].map((type) => (
              <button
                type="button"
                key={type}
                onClick={() => setDiscountType(type)}
                className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  discountType === type
                    ? 'border-brand-500 bg-brand-50 text-brand-700'
                    : 'border-surface-border text-stone-600'
                }`}
              >
                {type === 'percent' ? 'Percentage (%)' : `Flat (${currency})`}
              </button>
            ))}
          </div>
          <input
            type="number"
            min="0"
            step="0.01"
            max={discountType === 'percent' ? '100' : undefined}
            className="input-field"
            value={discountValue}
            onChange={(e) => setDiscountValue(e.target.value)}
            placeholder="0"
          />
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="btn-primary flex-1">Apply</button>
            <button
              type="button"
              onClick={() => {
                setDiscountValue('0');
              }}
              className="btn-secondary"
            >
              Clear
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        title="Settle Invoice"
        subtitle={activeInvoice ? `${activeInvoice.invoice_number} · Balance due: ${formatCurrency(Number(activeInvoice.grand_total) - Number(activeInvoice.paid_amount), currency)}` : ''}
        maxWidth="max-w-md"
      >
        {activeInvoice && (
          <form onSubmit={handleSettlePayment} className="space-y-4">
            <div className="rounded-xl bg-surface-muted p-3.5 text-xs space-y-1">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatCurrency(activeInvoice.subtotal, currency)}</span>
              </div>
              {Number(activeInvoice.discount_amount) > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span>-{formatCurrency(activeInvoice.discount_amount, currency)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>GST (CGST + SGST)</span>
                <span>{formatCurrency(activeInvoice.tax_amount, currency)}</span>
              </div>
              <div className="flex justify-between border-t border-stone-200 pt-1.5 text-base font-bold text-stone-900">
                <span>Grand Total</span>
                <span>{formatCurrency(activeInvoice.grand_total, currency)}</span>
              </div>
            </div>

            <div className="space-y-2.5">
              {paymentRows.map((row, idx) => (
                <div key={idx} className="rounded-xl border border-surface-border p-3 space-y-2">
                  <div className="grid grid-cols-4 gap-1.5">
                    {PAYMENT_METHODS.map((pm) => {
                      const Icon = pm.id === 'cash' ? Banknote : pm.id === 'card' ? CreditCard : pm.id === 'upi' ? Smartphone : Wallet;
                      return (
                        <button
                          key={pm.id}
                          type="button"
                          onClick={() => {
                            const next = [...paymentRows];
                            next[idx].method = pm.id;
                            setPaymentRows(next);
                          }}
                          className={`flex flex-col items-center gap-1 rounded-lg border py-2 text-[11px] font-semibold transition ${
                            row.method === pm.id
                              ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                              : 'border-surface-border text-stone-500'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          {pm.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      className="input-field py-2 text-xs font-bold"
                      placeholder="Amount"
                      value={row.amount}
                      onChange={(e) => {
                        const next = [...paymentRows];
                        next[idx].amount = e.target.value;
                        setPaymentRows(next);
                      }}
                    />
                    <input
                      type="text"
                      className="input-field py-2 text-xs"
                      placeholder="Ref / txn ID (optional)"
                      value={row.reference_no}
                      onChange={(e) => {
                        const next = [...paymentRows];
                        next[idx].reference_no = e.target.value;
                        setPaymentRows(next);
                      }}
                    />
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={() => setPaymentRows([...paymentRows, { method: 'cash', amount: '', reference_no: '' }])}
                className="text-xs font-semibold text-brand-700 hover:underline"
              >
                + Add split payment
              </button>
            </div>

            {activeOrder?.table_id && (
              <label className="flex items-center gap-2 text-xs text-stone-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={markCleaning}
                  onChange={(e) => setMarkCleaning(e.target.checked)}
                  className="rounded border-stone-300 text-brand-600"
                />
                Mark table as <strong>Cleaning</strong> after settlement
              </label>
            )}

            <button type="submit" disabled={busy} className="btn-primary w-full bg-emerald-600 hover:bg-emerald-700 py-3">
              <CheckCircle2 className="h-4 w-4" />
              Confirm Payment &amp; Print Receipt
            </button>
          </form>
        )}
      </Modal>

      <Modal
        open={transferModalOpen}
        onClose={() => setTransferModalOpen(false)}
        title="Move Order to Another Table"
        maxWidth="max-w-md"
      >
        <div className="grid grid-cols-3 gap-2">
          {tables
            .filter((t) => !t.active_order_id && t.status !== 'maintenance')
            .map((t) => (
              <button
                key={t.id}
                onClick={() => handleTransferTable(t.id)}
                className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-center hover:bg-emerald-100"
              >
                <div className="font-bold text-emerald-900">{t.table_code}</div>
                <div className="text-[11px] text-emerald-700">{t.section}</div>
              </button>
            ))}
        </div>
      </Modal>

      <Modal
        open={issueModalOpen}
        onClose={() => setIssueModalOpen(false)}
        title="Report Maintenance Issue"
        subtitle="Creates a ticket immediately for the Maintenance team"
      >
        <form onSubmit={handleReportIssue} className="space-y-3">
          <input
            required
            className="input-field"
            placeholder="Issue title (e.g., AC dripping near T04)"
            value={issueForm.title}
            onChange={(e) => setIssueForm({ ...issueForm, title: e.target.value })}
          />
          <textarea
            required
            rows={3}
            className="input-field"
            placeholder="Describe the problem briefly..."
            value={issueForm.description}
            onChange={(e) => setIssueForm({ ...issueForm, description: e.target.value })}
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              className="input-field"
              value={issueForm.priority}
              onChange={(e) => setIssueForm({ ...issueForm, priority: e.target.value })}
            >
              <option value="low">Low Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="high">High Priority</option>
              <option value="critical">Critical / Urgent</option>
            </select>
            <select
              className="input-field"
              value={issueForm.table_id}
              onChange={(e) => setIssueForm({ ...issueForm, table_id: e.target.value })}
            >
              <option value="">Not table-specific</option>
              {tables.map((t) => (
                <option key={t.id} value={t.id}>{t.table_code} — {t.display_name}</option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn-primary w-full">Submit Ticket</button>
        </form>
      </Modal>

      <ReceiptModal
        open={Boolean(receiptInvoice)}
        onClose={() => setReceiptInvoice(null)}
        invoice={receiptInvoice}
        currency={currency}
      />
    </Layout>
  );
}
