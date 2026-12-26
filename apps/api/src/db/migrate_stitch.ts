import { Client } from 'pg';
import 'dotenv/config';

async function run() {
  console.log('--- DB MIGRATION: ADD STITCH LINKPAY COLUMNS TO MANDATES ---');
  const client = new Client({
    connectionString: process.env.DATABASE_URL
  });
  try {
    await client.connect();
    await client.query(`
      ALTER TABLE mandates ADD COLUMN IF NOT EXISTS payment_method VARCHAR(30) DEFAULT 'DEBICHECK';
      ALTER TABLE mandates ADD COLUMN IF NOT EXISTS stitch_payment_token TEXT;
      ALTER TABLE mandates ADD COLUMN IF NOT EXISTS stitch_consent_id TEXT;
    `);
    console.log('Successfully altered mandates table to add payment_method, stitch_payment_token, and stitch_consent_id columns!');
  } catch (err) {
    console.error('Error executing migration:', err);
  } finally {
    await client.end();
  }
}

run();
