# Restaurant Billing & Maintenance Tracking System

Full-stack, single-repository monorepo web application built with **React (Vite + Tailwind CSS + Lucide Icons)**, **Node.js / Express**, and **PostgreSQL** (`pg`), featuring JWT authentication and strict role-based access control (RBAC).

---

## Repository Structure

```text
restaurant-app/
├── package.json              # Root convenience scripts
├── .env.example              # Reference environment variables
├── frontend/
│   ├── .env.example
│   └── src/
│       ├── shared/           # AuthContext, ProtectedRoute, api.js, Layout, Modal, ToastContext, format/constants
│       ├── pages/login/      # Single login page redirecting by role (+ demo role quick-fill)
│       ├── pages/pos/        # Combined Waiter + Cashier responsive UI (/pos) + Receipt print modal
│       ├── pages/kitchen/    # Kitchen Display System / KOT queue (/kitchen) + 86 item toggle
│       └── pages/admin/      # Admin Hub (/admin): Overview, Menu, Inventory, Maintenance, Reports, Users, Settings
└── backend/
    ├── .env.example
    └── src/
        ├── db/               # schema.sql, seed.sql, pool.js, migrate.js, seed.js
        ├── middleware/       # auth.js (JWT + requireRole), errorHandler.js
        ├── utils/            # billing.js (exact GST/discount/round-off), validation.js
        ├── routes/           # auth.js, tables.js, menu.js, orders.js, invoices.js, kitchen.js, admin.js
        └── server.js         # Express entry point
```

---

## Local Setup

### 1. Prerequisites
- **Node.js** 18+
- **PostgreSQL** 14+ (local install, Docker, or managed Postgres)

### 2. Configure Environment Variables
```powershell
# Backend
Copy-Item backend\.env.example backend\.env

# Frontend (optional; Vite already proxies /api -> http://localhost:5000)
Copy-Item frontend\.env.example frontend\.env
```
Update `DATABASE_URL` and `JWT_SECRET` in `backend/.env`.

### 3. Install Dependencies
```powershell
npm run install:all
```

### 4. Run Database Migration & Seed
Ensure your target PostgreSQL database exists (e.g., `CREATE DATABASE restaurant_erp;`), then run:

```powershell
# Using Node.js (no psql required):
npm run db:setup

# Or directly with psql:
psql "$env:DATABASE_URL" -f backend/src/db/schema.sql
psql "$env:DATABASE_URL" -f backend/src/db/seed.sql
```
Both `schema.sql` and `seed.sql` are **fully idempotent** and safe to re-run.

### 5. Start Development Servers
```powershell
npm run dev
```
- **Frontend:** http://localhost:5173
- **Backend API:** http://localhost:5000
- **Health Check:** http://localhost:5000/api/health

---

## Demo Accounts (Seeded)

| Role | Email | Password | Default Route | Capabilities |
|------|-------|----------|---------------|--------------|
| **Admin** | `admin@restaurant.local` | `Admin@123` | `/admin` | Full access to POS, Kitchen, Menu, Inventory, Maintenance, Reports, Staff & Settings |
| **Cashier** | `cashier@restaurant.local` | `Staff@123` | `/pos` | Tables, orders, KOT, discounts, GST invoices, split payments & receipts |
| **Waiter** | `waiter@restaurant.local` | `Staff@123` | `/pos` | Floor map, dine-in/takeaway orders, table transfers, fire KOT & issue reporting |
| **Kitchen** | `kitchen@restaurant.local` | `Staff@123` | `/kitchen` | Live station KOT queue, item prep states & 86/stock availability toggle |
| **Maintenance** | `maintenance@restaurant.local` | `Staff@123` | `/admin?tab=maintenance` | Equipment registry, breakdown tickets & preventive maintenance schedules |

---

## Key Backend API Endpoints

- `GET  /api/health` — Database & API health check
- `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/change-password`, `POST /api/auth/logout`
- `GET/POST/PATCH/DELETE /api/tables`, `PATCH /api/tables/:id/status`
- `GET /api/menu`, `POST/PATCH /api/menu/categories`, `POST/PATCH/DELETE /api/menu/items`, `PATCH /api/menu/items/:id/availability`
- `GET/POST /api/orders`, `GET /api/orders/:id`, `POST /api/orders/:id/items`, `PATCH/DELETE /api/orders/:id/items/:itemId`, `POST /api/orders/:id/kot`, `PATCH /api/orders/:id/discount`, `PATCH /api/orders/:id/status`, `POST /api/orders/:id/transfer-table`
- `GET /api/invoices`, `GET /api/invoices/:id`, `POST /api/invoices/generate`, `POST /api/invoices/:id/payments`
- `GET /api/kitchen/queue`, `PATCH /api/kitchen/tickets/:id/status`, `PATCH /api/kitchen/items/:id/status`
- `GET /api/admin/dashboard`, `GET /api/admin/reports/sales`
- `GET/POST/PATCH /api/admin/inventory`, `POST /api/admin/inventory/:id/adjust`
- `GET /api/admin/maintenance/overview`, `POST/PATCH /api/admin/maintenance/tickets`, `POST/PATCH /api/admin/maintenance/assets`, `POST /api/admin/maintenance/schedules`, `POST /api/admin/maintenance/schedules/:id/complete`
- `GET/POST/PATCH /api/admin/users`, `GET/PATCH /api/admin/settings`, `GET /api/admin/audit-logs`

---

## Deploy to Production (Vercel + Render + Supabase)

This repo includes [render.yaml](render.yaml), [frontend/vercel.json](frontend/vercel.json), and [.gitignore](.gitignore) (keeps `.env` secrets out of Git).

### 1. Push `restaurant-app/` to GitHub
Create a new empty repository on GitHub, then from inside `restaurant-app/`:
```powershell
cd c:\Users\Kranthi\Restaurant_erp\restaurant-app
git init
git add .
git status   # verify backend/.env is NOT listed
git commit -m "Initial commit: Restaurant Billing & Maintenance ERP"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

### 2. Deploy Backend API on Render
1. Go to https://render.com → **New +** → **Blueprint** (or **Web Service**) and connect your GitHub repo.
2. Render reads `render.yaml` automatically (`rootDir: backend`, health check `/api/health`).
   - If creating a manual **Web Service**, set:
     - **Root Directory:** `backend`
     - **Build Command:** `npm ci`
     - **Start Command:** `npm start`
3. Set these Environment Variables in Render:
   - `DATABASE_URL` = your Supabase **Session pooler** URI (`postgresql://postgres.<ref>:<pass>@aws-0-<region>.pooler.supabase.com:5432/postgres`)
   - `PG_SSL` = `true`
   - `NODE_ENV` = `production`
   - `JWT_SECRET` = long random secret (auto-generated via Blueprint)
   - `CLIENT_ORIGIN` = your Vercel URL (update right after Step 3, e.g. `https://your-app.vercel.app`)
4. Wait for deploy to finish, then verify `https://<your-render-service>.onrender.com/api/health` returns `"database": "connected"`.

### 3. Deploy Frontend on Vercel
1. Go to https://vercel.com → **Add New…** → **Project** → import the same GitHub repo.
2. Configure:
   - **Framework Preset:** `Vite`
   - **Root Directory:** `frontend`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Add Environment Variable:
   - `VITE_API_URL` = `https://<your-render-service>.onrender.com/api` *(note the trailing `/api`)*
4. Click **Deploy**.

### 4. Finish CORS Hookup
Copy your live Vercel URL (e.g. `https://your-app.vercel.app`), go back to Render → **Environment**, set `CLIENT_ORIGIN` to that URL, and save (Render auto-restarts).
*(Note: Render's free tier sleeps after inactivity, so the first request after sleep can take ~30–50s — the frontend timeout is already set to 45s.)*

