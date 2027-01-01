const fs = require('fs');
const path = require('path');
const { pool } = require('./pool');

async function migrate() {
  const sqlPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  console.log('Running schema migration from schema.sql...');
  await pool.query(sql);
  console.log('Schema migration completed successfully.');
}

migrate()
  .catch((err) => {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
