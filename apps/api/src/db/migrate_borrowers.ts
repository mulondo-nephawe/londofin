import { Client } from 'pg';

async function run() {
  console.log('--- DB MIGRATION: ADD BORROWER PASSWORD_HASH ---');
  const client = new Client({
    connectionString: 'postgresql://loanmaster:loanmaster_dev_2025@127.0.0.1:5433/loanmaster_pro'
  });
  try {
    await client.connect();
    await client.query(`ALTER TABLE borrowers ADD COLUMN IF NOT EXISTS password_hash VARCHAR(255);`);
    console.log('Successfully altered borrowers table to add password_hash column!');
  } catch (err) {
    console.error('Error executing migration:', err);
  } finally {
    await client.end();
  }
}

run();
