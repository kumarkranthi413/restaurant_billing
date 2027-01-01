import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Flame, Eye, EyeOff, ArrowRight, ShieldCheck, LayoutGrid, ChefHat, Wrench, Receipt } from 'lucide-react';
import { useAuth } from '../../shared/AuthContext';
import { getErrorMessage } from '../../shared/api';
import { ROLE_HOME } from '../../shared/constants';

const DEMO_ACCOUNTS = [
  { role: 'Admin', email: 'admin@restaurant.local', pass: 'Admin@123', desc: 'Full ERP, menu, stock, reports', icon: ShieldCheck, color: 'text-violet-700 bg-violet-50 border-violet-200' },
  { role: 'Cashier', email: 'cashier@restaurant.local', pass: 'Staff@123', desc: 'POS billing, discounts, invoices', icon: Receipt, color: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  { role: 'Waiter', email: 'waiter@restaurant.local', pass: 'Staff@123', desc: 'Tables, orders, fire KOT', icon: LayoutGrid, color: 'text-sky-700 bg-sky-50 border-sky-200' },
  { role: 'Kitchen', email: 'kitchen@restaurant.local', pass: 'Staff@123', desc: 'Live KDS & KOT prep queue', icon: ChefHat, color: 'text-amber-800 bg-amber-50 border-amber-200' },
  { role: 'Maintenance', email: 'maintenance@restaurant.local', pass: 'Staff@123', desc: 'Assets, tickets & PM schedules', icon: Wrench, color: 'text-slate-700 bg-slate-100 border-slate-200' },
];

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await login(email.trim(), password);
      navigate(ROLE_HOME[user.role] || '/pos', { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, 'Invalid credentials. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  const quickFill = (account) => {
    setEmail(account.email);
    setPassword(account.pass);
    setError('');
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-surface-canvas">
      {/* Left hospitality visual panel */}
      <div className="hidden lg:flex lg:col-span-5 xl:col-span-6 flex-col justify-between bg-stone-900 p-10 text-white relative overflow-hidden">
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-brand-600/25 blur-3xl" />
        <div className="absolute -left-20 bottom-10 h-72 w-72 rounded-full bg-amber-500/15 blur-3xl" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-600 shadow-lg">
            <Flame className="h-6 w-6" />
          </div>
          <div>
            <div className="font-display text-xl font-bold tracking-tight">Saffron &amp; Hearth</div>
            <div className="text-xs text-stone-400">Restaurant Billing &amp; Maintenance ERP</div>
          </div>
        </div>

        <div className="relative z-10 max-w-lg space-y-6">
          <h1 className="font-display text-4xl xl:text-5xl font-bold leading-tight text-white">
            One calm workspace for service, kitchen, and upkeep.
          </h1>
          <p className="text-stone-300 text-base leading-relaxed">
            Seamless table ordering, station-routed KOT displays, GST-compliant invoicing, inventory
            alerts, and preventive equipment maintenance — all behind role-based access control.
          </p>
          <div className="grid grid-cols-3 gap-4 pt-2">
            {[
              ['POS & Billing', 'Waiter + Cashier unified'],
              ['Live KDS', 'Station KOT routing'],
              ['Maintenance', 'Assets & PM tickets'],
            ].map(([title, sub]) => (
              <div key={title} className="rounded-xl border border-white/10 bg-white/5 p-3.5">
                <div className="text-sm font-semibold text-white">{title}</div>
                <div className="mt-0.5 text-xs text-stone-400">{sub}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 text-xs text-stone-500">
          PostgreSQL · Express · React · JWT RBAC
        </div>
      </div>

      {/* Right login card */}
      <div className="lg:col-span-7 xl:col-span-6 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white">
              <Flame className="h-5 w-5" />
            </div>
            <div>
              <div className="font-display text-lg font-bold text-stone-900">Saffron &amp; Hearth</div>
              <div className="text-xs text-stone-500">Billing &amp; Maintenance ERP</div>
            </div>
          </div>

          <div>
            <h2 className="text-2xl font-bold tracking-tight text-stone-900">Sign in to your shift</h2>
            <p className="mt-1 text-sm text-stone-500">
              You will be redirected automatically to your role workspace.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="card p-6 space-y-4">
            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700">
                {error}
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-stone-600">
                Work Email
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                className="input-field"
                placeholder="name@restaurant.local"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-stone-600">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  className="input-field pr-10"
                  placeholder="Enter password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowPass((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
                  aria-label="Toggle password visibility"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full py-3">
              {submitting ? 'Signing in...' : 'Sign In'}
              {!submitting && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>

          {/* Quick-fill demo credentials */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wide text-stone-400">
              Quick-fill seeded demo role
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((acc) => {
                const Icon = acc.icon;
                return (
                  <button
                    key={acc.role}
                    type="button"
                    onClick={() => quickFill(acc)}
                    className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-left transition hover:shadow-sm ${acc.color}`}
                  >
                    <Icon className="h-4 w-4 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold">{acc.role}</div>
                      <div className="text-[11px] opacity-80 truncate">{acc.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
