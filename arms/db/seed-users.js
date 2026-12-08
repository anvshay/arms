import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.resolve(__dirname, '../server/package.json'));
const bcrypt = require('bcrypt');
const pg = require('pg');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../server/.env') });

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/arms',
});

const DEMO_PASSWORD = 'Password123!';

async function main() {
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const res = await pool.query(
    `UPDATE user_account
        SET password_hash = $1
      WHERE username IN (
        'anushay','sara','omar',
        'hasnain','ayesha_staff',
        'capt_tariq','fo_bilal','purser_zara','crew_expired',
        'nabiha'
      )
      RETURNING username, user_role`,
    [hash]
  );
  console.log(`Updated bcrypt password hashes for ${res.rowCount} demo accounts:`);
  for (const row of res.rows) {
    console.log(`  - ${row.username} (${row.user_role}) -> password: ${DEMO_PASSWORD}`);
  }
  await pool.end();
}

main().catch((err) => {
  console.error('Failed to seed user passwords:', err);
  process.exit(1);
});
