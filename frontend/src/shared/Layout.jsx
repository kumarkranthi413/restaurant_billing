import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Flame,
  LayoutGrid,
  ChefHat,
  ShieldCheck,
  Wrench,
  LogOut,
  Clock,
} from 'lucide-react';
import { useAuth } from './AuthContext';
import { ROLE_BADGE_STYLES, ROLE_LABELS } from './constants';

export default function Layout({ children, rightSlot = null }) {
  const { user, settings, logout, hasRole } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const navItems = [
    {
      to: '/pos',
      label: 'POS',
      icon: LayoutGrid,
      visible: hasRole('admin', 'waiter', 'cashier'),
    },
    {
      to: '/kitchen',
      label: 'Kitchen',
      icon: ChefHat,
      visible: hasRole('admin', 'kitchen', 'waiter', 'cashier'),
    },
    {
      to: '/admin',
      label: user?.role === 'maintenance' ? 'Maintenance' : 'Admin',
      icon: user?.role === 'maintenance' ? Wrench : ShieldCheck,
      visible: hasRole('admin', 'maintenance'),
    },
  ].filter((item) => item.visible);

  const timeString = new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="min-h-screen flex flex-col bg-surface-canvas">
      <header className="sticky top-0 z-30 border-b border-surface-border bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between gap-4 px-4 sm:px-6">
          {/* Brand */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
              <Flame className="h-5 w-5" />
            </div>
            <div className="hidden sm:block truncate">
              <div className="font-display text-base font-bold leading-tight text-stone-900 truncate">
                {settings?.restaurant_name || 'Saffron & Hearth Bistro'}
              </div>
              <div className="text-[11px] font-medium text-stone-500">
                Billing &amp; Maintenance ERP
              </div>
            </div>
          </div>

          {/* Primary Navigation */}
          <nav className="flex items-center gap-1 rounded-xl bg-surface-muted p-1">
            {navItems.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition ${
                    isActive
                      ? 'bg-white text-brand-700 shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`
                }
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>

          {/* Right user controls */}
          <div className="flex items-center gap-2 sm:gap-3">
            {rightSlot}
            <div className="hidden lg:flex items-center gap-1.5 text-xs font-medium text-stone-500">
              <Clock className="h-3.5 w-3.5" />
              <span>{timeString}</span>
            </div>
            <div className="hidden md:flex items-center gap-2 border-l border-surface-border pl-3">
              <div className="text-right leading-tight">
                <div className="text-xs font-bold text-stone-900">{user?.full_name}</div>
                <span className={`badge mt-0.5 text-[10px] py-0 px-2 ${ROLE_BADGE_STYLES[user?.role] || 'bg-stone-100 text-stone-700'}`}>
                  {ROLE_LABELS[user?.role] || user?.role}
                </span>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-surface-border bg-white px-3 py-2 text-xs font-semibold text-stone-700 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
              title="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-[1600px] px-4 py-4 sm:px-6 sm:py-5">
        {children}
      </main>
    </div>
  );
}
