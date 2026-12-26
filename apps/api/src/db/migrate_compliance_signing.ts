import { Client } from 'pg';
import 'dotenv/config';

async function run() {
  console.log('--- DB MIGRATION: ADD COMPLIANCE SIGNING COLUMNS TO LOANS ---');
  const client = new Client({
    connectionString: process.env.DATABASE_URL
  });
  try {
    await client.connect();
    await client.query(`
      ALTER TABLE loans ADD COLUMN IF NOT EXISTS form_qa_s3 TEXT;
      ALTER TABLE loans ADD COLUMN IF NOT EXISTS form_l_s3 TEXT;
      ALTER TABLE loans ADD COLUMN IF NOT EXISTS form_qa_signed_at TIMESTAMPTZ;
      ALTER TABLE loans ADD COLUMN IF NOT EXISTS form_l_signed_at TIMESTAMPTZ;
    `);
    console.log('Successfully altered loans table to add form_qa_s3, form_l_s3, form_qa_signed_at, and form_l_signed_at columns!');
  } catch (err) {
    console.error('Error executing migration:', err);
  } finally {
    await client.end();
  }
}

run();
