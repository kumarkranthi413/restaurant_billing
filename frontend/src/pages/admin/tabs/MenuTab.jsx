import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Edit2, Trash2, FolderPlus, Search } from 'lucide-react';
import api, { getErrorMessage } from '../../../shared/api';
import { useAuth } from '../../../shared/AuthContext';
import { useToast } from '../../../shared/ToastContext';
import Modal from '../../../shared/Modal';
import { formatCurrency } from '../../../shared/format';
import { STATIONS } from '../../../shared/constants';

const EMPTY_ITEM = {
  category_id: '',
  sku: '',
  name: '',
  description: '',
  price: '',
  cost_price: '',
  is_veg: true,
  is_spicy: false,
  prep_time_minutes: 15,
  station: 'Hot Kitchen',
  is_available: true,
};

export default function MenuTab() {
  const { currency } = useAuth();
  const { showToast } = useToast();
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [filterCat, setFilterCat] = useState('all');
  const [search, setSearch] = useState('');
  const [itemModal, setItemModal] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [form, setForm] = useState(EMPTY_ITEM);
  const [catModal, setCatModal] = useState(false);
  const [catForm, setCatForm] = useState({ name: '', description: '', sort_order: 0 });

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/menu');
      setCategories(data.categories);
      setItems(data.items);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const openAddItem = () => {
    setEditingItem(null);
    setForm({ ...EMPTY_ITEM, category_id: categories[0]?.id || '' });
    setItemModal(true);
  };

  const openEditItem = (item) => {
    setEditingItem(item);
    setForm({
      category_id: item.category_id,
      sku: item.sku || '',
      name: item.name,
      description: item.description || '',
      price: item.price,
      cost_price: item.cost_price,
      is_veg: item.is_veg,
      is_spicy: item.is_spicy,
      prep_time_minutes: item.prep_time_minutes,
      station: item.station,
      is_available: item.is_available,
    });
    setItemModal(true);
  };

  const saveItem = async (e) => {
    e.preventDefault();
    try {
      if (editingItem) {
        await api.patch(`/menu/items/${editingItem.id}`, form);
        showToast('Menu item updated.');
      } else {
        await api.post('/menu/items', form);
        showToast('Menu item added.');
      }
      setItemModal(false);
      load();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const toggleAvailability = async (item) => {
    try {
      await api.patch(`/menu/items/${item.id}/availability`, { is_available: !item.is_available });
      load();
      showToast(`${item.name} marked ${!item.is_available ? 'available' : 'unavailable'}.`);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const deleteItem = async (item) => {
    if (!window.confirm(`Delete "${item.name}" from menu?`)) return;
    try {
      await api.delete(`/menu/items/${item.id}`);
      showToast('Menu item deleted.');
      load();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const saveCategory = async (e) => {
    e.preventDefault();
    try {
      await api.post('/menu/categories', catForm);
      setCatModal(false);
      setCatForm({ name: '', description: '', sort_order: 0 });
      showToast('Category added.');
      load();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const visibleItems = items.filter((item) => {
    if (filterCat !== 'all' && String(item.category_id) !== String(filterCat)) return false;
    if (search.trim() && !item.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-stone-900">Menu Catalog</h2>
          <p className="text-xs text-stone-500">{items.length} dishes across {categories.length} categories</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setCatModal(true)} className="btn-secondary text-xs py-2">
            <FolderPlus className="h-3.5 w-3.5" /> Add Category
          </button>
          <button onClick={openAddItem} className="btn-primary text-xs py-2">
            <Plus className="h-3.5 w-3.5" /> Add Menu Item
          </button>
        </div>
      </div>

      <div className="card p-3 flex flex-wrap gap-2 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            className="input-field pl-9 py-2 text-xs"
            placeholder="Search menu items..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          className="input-field w-auto py-2 text-xs"
          value={filterCat}
          onChange={(e) => setFilterCat(e.target.value)}
        >
          <option value="all">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name} ({c.item_count})</option>
          ))}
        </select>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-surface-muted/60 text-stone-500 uppercase tracking-wide">
              <tr>
                <th className="px-4 py-2.5">Item</th>
                <th className="px-4 py-2.5">Category</th>
                <th className="px-4 py-2.5">Station</th>
                <th className="px-4 py-2.5">Diet</th>
                <th className="px-4 py-2.5 text-right">Price</th>
                <th className="px-4 py-2.5 text-right">Cost</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {visibleItems.map((item) => (
                <tr key={item.id} className="hover:bg-stone-50/70">
                  <td className="px-4 py-3">
                    <div className="font-bold text-stone-900">{item.name}</div>
                    <div className="text-[11px] text-stone-500">{item.sku || '—'} · {item.prep_time_minutes}m prep</div>
                  </td>
                  <td className="px-4 py-3 text-stone-600">{item.category_name}</td>
                  <td className="px-4 py-3">{item.station}</td>
                  <td className="px-4 py-3">
                    <span className={`badge ${item.is_veg ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                      {item.is_veg ? 'Veg' : 'Non-Veg'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right font-bold">{formatCurrency(item.price, currency)}</td>
                  <td className="px-4 py-3 text-right text-stone-500">{formatCurrency(item.cost_price, currency)}</td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => toggleAvailability(item)}
                      className={`badge transition ${
                        item.is_available ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200' : 'bg-rose-100 text-rose-700 hover:bg-rose-200'
                      }`}
                    >
                      {item.is_available ? 'Available' : "86'd"}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right space-x-1">
                    <button onClick={() => openEditItem(item)} className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900">
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => deleteItem(item)} className="rounded-lg p-1.5 text-stone-500 hover:bg-rose-50 hover:text-rose-600">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={itemModal} onClose={() => setItemModal(false)} title={editingItem ? 'Edit Menu Item' : 'Add Menu Item'}>
        <form onSubmit={saveItem} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="mb-1 block font-semibold text-stone-600">Dish Name *</label>
              <input required className="input-field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-stone-600">Category *</label>
              <select required className="input-field" value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })}>
                <option value="">Select category</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-stone-600">SKU</label>
              <input className="input-field" placeholder="e.g. CUR-105" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-stone-600">Selling Price *</label>
              <input required type="number" step="0.01" min="0" className="input-field" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-stone-600">Cost Price</label>
              <input type="number" step="0.01" min="0" className="input-field" value={form.cost_price} onChange={(e) => setForm({ ...form, cost_price: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-stone-600">Kitchen Station</label>
              <select className="input-field" value={form.station} onChange={(e) => setForm({ ...form, station: e.target.value })}>
                {STATIONS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-stone-600">Prep Time (min)</label>
              <input type="number" min="0" className="input-field" value={form.prep_time_minutes} onChange={(e) => setForm({ ...form, prep_time_minutes: e.target.value })} />
            </div>
            <div className="col-span-2">
              <label className="mb-1 block font-semibold text-stone-600">Description</label>
              <textarea rows={2} className="input-field" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="col-span-2 flex gap-5 pt-1">
              <label className="inline-flex items-center gap-2 font-medium text-stone-700">
                <input type="checkbox" checked={form.is_veg} onChange={(e) => setForm({ ...form, is_veg: e.target.checked })} /> Vegetarian
              </label>
              <label className="inline-flex items-center gap-2 font-medium text-stone-700">
                <input type="checkbox" checked={form.is_spicy} onChange={(e) => setForm({ ...form, is_spicy: e.target.checked })} /> Spicy
              </label>
              <label className="inline-flex items-center gap-2 font-medium text-stone-700">
                <input type="checkbox" checked={form.is_available} onChange={(e) => setForm({ ...form, is_available: e.target.checked })} /> Available
              </label>
            </div>
          </div>
          <button type="submit" className="btn-primary w-full mt-2">{editingItem ? 'Save Changes' : 'Create Item'}</button>
        </form>
      </Modal>

      <Modal open={catModal} onClose={() => setCatModal(false)} title="Add Menu Category" maxWidth="max-w-sm">
        <form onSubmit={saveCategory} className="space-y-3 text-xs">
          <input required className="input-field" placeholder="Category name" value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} />
          <input className="input-field" placeholder="Description (optional)" value={catForm.description} onChange={(e) => setCatForm({ ...catForm, description: e.target.value })} />
          <input type="number" className="input-field" placeholder="Sort order" value={catForm.sort_order} onChange={(e) => setCatForm({ ...catForm, sort_order: Number(e.target.value) })} />
          <button type="submit" className="btn-primary w-full">Create Category</button>
        </form>
      </Modal>
    </div>
  );
}
