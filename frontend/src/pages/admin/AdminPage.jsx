import React, { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  LayoutDashboard,
  UtensilsCrossed,
  Boxes,
  Wrench,
  BarChart3,
  Users,
  Settings,
} from 'lucide-react';
import Layout from '../../shared/Layout';
import { useAuth } from '../../shared/AuthContext';
import OverviewTab from './tabs/OverviewTab';
import MenuTab from './tabs/MenuTab';
import InventoryTab from './tabs/InventoryTab';
import MaintenanceTab from './tabs/MaintenanceTab';
import ReportsTab from './tabs/ReportsTab';
import UsersTab from './tabs/UsersTab';
import SettingsTab from './tabs/SettingsTab';

export default function AdminPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const isMaintenanceOnly = user?.role === 'maintenance';

  const tabs = useMemo(() => {
    if (isMaintenanceOnly) {
      return [{ id: 'maintenance', label: 'Maintenance', icon: Wrench }];
    }
    return [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'menu', label: 'Menu', icon: UtensilsCrossed },
      { id: 'inventory', label: 'Inventory', icon: Boxes },
      { id: 'maintenance', label: 'Maintenance', icon: Wrench },
      { id: 'reports', label: 'Reports', icon: BarChart3 },
      { id: 'users', label: 'Staff & RBAC', icon: Users },
      { id: 'settings', label: 'Settings', icon: Settings },
    ];
  }, [isMaintenanceOnly]);

  const requestedTab = searchParams.get('tab');
  const activeTab = tabs.some((t) => t.id === requestedTab) ? requestedTab : tabs[0].id;

  const setActiveTab = (tabId) => {
    setSearchParams({ tab: tabId });
  };

  return (
    <Layout>
      {tabs.length > 1 && (
        <div className="mb-5 flex gap-1.5 overflow-x-auto rounded-2xl border border-surface-border bg-white p-1.5 shadow-soft">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`shrink-0 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                activeTab === id
                  ? 'bg-stone-900 text-white shadow-sm'
                  : 'text-stone-600 hover:bg-surface-muted hover:text-stone-900'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>
      )}

      {activeTab === 'overview' && <OverviewTab onNavigateTab={setActiveTab} />}
      {activeTab === 'menu' && <MenuTab />}
      {activeTab === 'inventory' && <InventoryTab />}
      {activeTab === 'maintenance' && <MaintenanceTab />}
      {activeTab === 'reports' && <ReportsTab />}
      {activeTab === 'users' && <UsersTab />}
      {activeTab === 'settings' && <SettingsTab />}
    </Layout>
  );
}
