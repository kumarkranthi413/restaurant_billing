const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { pool } = require('./pool');

const DEMO_USERS = [
  {
    full_name: 'Aarav Mehta',
    email: 'admin@restaurant.local',
    phone: '+91 98450 10001',
    role: 'admin',
    password: process.env.SEED_ADMIN_PASSWORD || 'Admin@123',
  },
  {
    full_name: 'Priya Nair',
    email: 'cashier@restaurant.local',
    phone: '+91 98450 10002',
    role: 'cashier',
    password: process.env.SEED_STAFF_PASSWORD || 'Staff@123',
  },
  {
    full_name: 'Rohan Kulkarni',
    email: 'waiter@restaurant.local',
    phone: '+91 98450 10003',
    role: 'waiter',
    password: process.env.SEED_STAFF_PASSWORD || 'Staff@123',
  },
  {
    full_name: 'Chef Kabir Sharma',
    email: 'kitchen@restaurant.local',
    phone: '+91 98450 10004',
    role: 'kitchen',
    password: process.env.SEED_STAFF_PASSWORD || 'Staff@123',
  },
  {
    full_name: 'Vikram Rao',
    email: 'maintenance@restaurant.local',
    phone: '+91 98450 10005',
    role: 'maintenance',
    password: process.env.SEED_STAFF_PASSWORD || 'Staff@123',
  },
];

async function seed() {
  const sqlPath = path.join(__dirname, 'seed.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');

  console.log('Running idempotent seed.sql...');
  await pool.query(sql);

  // Ensure demo accounts have fresh bcryptjs password hashes for the configured passwords
  for (const user of DEMO_USERS) {
    const hash = await bcrypt.hash(user.password, 10);
    await pool.query(
      `INSERT INTO users (full_name, email, phone, role, password_hash, is_active)
       VALUES ($1, $2, $3, $4, $5, true)
       ON CONFLICT (email) DO NOTHING`,
      [user.full_name, user.email, user.phone, user.role, hash]
    );
  }

  console.log('Seed completed successfully.');
  console.log('Demo accounts:');
  console.log('  Admin:       admin@restaurant.local / Admin@123');
  console.log('  Cashier:     cashier@restaurant.local / Staff@123');
  console.log('  Waiter:      waiter@restaurant.local / Staff@123');
  console.log('  Kitchen:     kitchen@restaurant.local / Staff@123');
  console.log('  Maintenance: maintenance@restaurant.local / Staff@123');
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
