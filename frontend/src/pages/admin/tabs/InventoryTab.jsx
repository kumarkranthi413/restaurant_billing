import React, { useState, useEffect, useCallback } from 'react';
import { Plus, ArrowUpDown, AlertTriangle, Package } from 'lucide-react';
import api, { getErrorMessage } from '../../../shared/api';
import { useAuth } from '../../../shared/AuthContext';
import { useToast } from '../../../shared/ToastContext';
import Modal from '../../../shared/Modal';
import { formatCurrency, formatDateTime, titleCase } from '../../../shared/format';

export default function InventoryTab() {
  const { currency } = useAuth();
  const { showToast } = useToast();
  const [items, setItems] = useState([]);
  const [movements, setMovements] = useState([]);
  const [lowOnly, setLowOnly] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [adjustItem, setAdjustItem] = useState(null);
  const [newItem, setNewItem] = useState({
    sku: '',
    name: '',
    category: 'Pantry',
    unit: 'kg',
    current_stock: 0,
    reorder_level: 5,
    unit_cost: 0,
    supplier_name: '',
  });
  const [adjustForm, setAdjustForm] = useState({
    movement_type: 'restock',
    quantity: '',
    reference_note: '',
  });

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/admin/inventory${lowOnly ? '?low_stock_only=true' : ''}`);
      setItems(data.items);
      setMovements(data.movements);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }, [lowOnly, showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAddItem = async (e) => {
    e.preventDefault();
    try {
      await api.post('/admin/inventory', newItem);
      setAddOpen(false);
      setNewItem({ sku: '', name: '', category: 'Pantry', unit: 'kg', current_stock: 0, reorder_level: 5, unit_cost: 0, supplier_name: '' });
      showToast('Inventory item added.');
      load();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleAdjust = async (e) => {
    e.preventDefault();
    if (!adjustItem) return;
    try {
      await api.post(`/admin/inventory/${adjustItem.id}/adjust`, {
        movement_type: adjustForm.movement_type,
        quantity: Number(adjustForm.quantity),
        reference_note: adjustForm.reference_note,
      });
      setAdjustItem(null);
      setAdjustForm({ movement_type: 'restock', quantity: '', reference_note: '' });
      showToast('Stock level updated.');
      load();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const lowCount = items.filter((i) => i.is_low_stock).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-stone-900">Inventory &amp; Stock Control</h2>
          <p className="text-xs text-stone-500">
            {items.length} tracked ingredients ·{' '}
            <span className={lowCount > 0 ? 'font-bold text-amber-700' : ''}>{lowCount} low stock alert(s)</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 cursor-pointer mr-1">
            <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} className="rounded border-stone-300" />
            Low stock only
          </label>
          <button onClick={() => setAddOpen(true)} className="btn-primary text-xs py-2">
            <Plus className="h-3.5 w-3.5" /> Add Ingredient
          </button>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-surface-muted/60 text-stone-500 uppercase tracking-wide">
              <tr>
                <th className="px-4 py-2.5">Item</th>
                <th className="px-4 py-2.5">Category</th>
                <th className="px-4 py-2.5">Supplier</th>
                <th className="px-4 py-2.5 text-right">Current Stock</th>
                <th className="px-4 py-2.5 text-right">Reorder At</th>
                <th className="px-4 py-2.5 text-right">Unit Cost</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {items.map((item) => (
                <tr key={item.id} className={item.is_low_stock ? 'bg-amber-50/40' : 'hover:bg-stone-50/70'}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      {item.is_low_stock ? (
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                      ) : (
                        <Package className="h-3.5 w-3.5 text-stone-400 shrink-0" />
                      )}
                      <div>
                        <div className="font-bold text-stone-900">{item.name}</div>
                        <div className="text-[11px] text-stone-500">{item.sku}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-stone-600">{item.category}</td>
                  <td className="px-4 py-3 text-stone-600">{item.supplier_name || '—'}</td>
                  <td className="px-4 py-3 text-right font-bold">
                    <span className={item.is_low_stock ? 'text-amber-700' : 'text-stone-900'}>
                      {Number(item.current_stock)} {item.unit}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right text-stone-500">{Number(item.reorder_level)} {item.unit}</td>
                  <td className="px-4 py-3 text-right">{formatCurrency(item.unit_cost, currency)}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => {
                        setAdjustItem(item);
                        setAdjustForm({ movement_type: 'restock', quantity: '', reference_note: '' });
                      }}
                      className="btn-secondary py-1.5 px-2.5 text-xs"
                    >
                      <ArrowUpDown className="h-3 w-3" /> Adjust
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Stock Movement Log */}
      <div className="card overflow-hidden">
        <div className="border-b border-surface-border px-5 py-3">
          <h3 className="text-sm font-bold text-stone-900">Recent Stock Movements</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-surface-muted/60 text-stone-500 uppercase tracking-wide">
              <tr>
                <th className="px-4 py-2">Date</th>
                <th className="px-4 py-2">Ingredient</th>
                <th className="px-4 py-2">Type</th>
                <th className="px-4 py-2 text-right">Change</th>
                <th className="px-4 py-2 text-right">New Balance</th>
                <th className="px-4 py-2">Note</th>
                <th className="px-4 py-2">By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {movements.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-2.5 text-stone-500">{formatDateTime(m.created_at)}</td>
                  <td className="px-4 py-2.5 font-semibold text-stone-900">{m.item_name}</td>
                  <td className="px-4 py-2.5">
                    <span className={`badge ${
                      m.movement_type === 'restock' ? 'bg-emerald-100 text-emerald-700' :
                      m.movement_type === 'waste' ? 'bg-rose-100 text-rose-700' : 'bg-stone-100 text-stone-700'
                    }`}>
                      {titleCase(m.movement_type)}
                    </span>
                  </td>
                  <td className={`px-4 py-2.5 text-right font-bold ${Number(m.quantity_delta) >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                    {Number(m.quantity_delta) > 0 ? '+' : ''}{Number(m.quantity_delta)} {m.unit}
                  </td>
                  <td className="px-4 py-2.5 text-right">{Number(m.new_stock)} {m.unit}</td>
                  <td className="px-4 py-2.5 text-stone-500">{m.reference_note || '—'}</td>
                  <td className="px-4 py-2.5 text-stone-500">{m.user_name || '—'}</td>
                </tr>
              ))}
              {!movements.length && (
                <tr><td colSpan="7" className="px-4 py-6 text-center text-stone-400">No stock movements logged yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Inventory Ingredient">
        <form onSubmit={handleAddItem} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <input required className="input-field" placeholder="SKU (e.g. ING-020)" value={newItem.sku} onChange={(e) => setNewItem({ ...newItem, sku: e.target.value })} />
            <input required className="input-field" placeholder="Category (Dairy, Produce...)" value={newItem.category} onChange={(e) => setNewItem({ ...newItem, category: e.target.value })} />
            <input required className="input-field col-span-2" placeholder="Ingredient Name" value={newItem.name} onChange={(e) => setNewItem({ ...newItem, name: e.target.value })} />
            <input required className="input-field" placeholder="Unit (kg, L, pcs)" value={newItem.unit} onChange={(e) => setNewItem({ ...newItem, unit: e.target.value })} />
            <input type="number" step="0.001" min="0" className="input-field" placeholder="Initial Stock" value={newItem.current_stock} onChange={(e) => setNewItem({ ...newItem, current_stock: e.target.value })} />
            <input type="number" step="0.001" min="0" className="input-field" placeholder="Reorder Level" value={newItem.reorder_level} onChange={(e) => setNewItem({ ...newItem, reorder_level: e.target.value })} />
            <input type="number" step="0.01" min="0" className="input-field" placeholder="Unit Cost" value={newItem.unit_cost} onChange={(e) => setNewItem({ ...newItem, unit_cost: e.target.value })} />
            <input className="input-field col-span-2" placeholder="Supplier Name" value={newItem.supplier_name} onChange={(e) => setNewItem({ ...newItem, supplier_name: e.target.value })} />
          </div>
          <button type="submit" className="btn-primary w-full">Save Ingredient</button>
        </form>
      </Modal>

      <Modal
        open={Boolean(adjustItem)}
        onClose={() => setAdjustItem(null)}
        title={`Adjust Stock: ${adjustItem?.name || ''}`}
        subtitle={`Current stock: ${adjustItem?.current_stock || 0} ${adjustItem?.unit || ''}`}
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleAdjust} className="space-y-3 text-xs">
          <select className="input-field" value={adjustForm.movement_type} onChange={(e) => setAdjustForm({ ...adjustForm, movement_type: e.target.value })}>
            <option value="restock">Restock (+)</option>
            <option value="usage">Kitchen Usage (−)</option>
            <option value="waste">Spoilage / Waste (−)</option>
            <option value="adjustment">Manual Adjustment (+/−)</option>
          </select>
          <input required type="number" step="0.001" className="input-field" placeholder={`Quantity (${adjustItem?.unit || ''})`} value={adjustForm.quantity} onChange={(e) => setAdjustForm({ ...adjustForm, quantity: e.target.value })} />
          <input className="input-field" placeholder="Reference note / invoice #" value={adjustForm.reference_note} onChange={(e) => setAdjustForm({ ...adjustForm, reference_note: e.target.value })} />
          <button type="submit" className="btn-primary w-full">Apply Stock Update</button>
        </form>
      </Modal>
    </div>
  );
}
