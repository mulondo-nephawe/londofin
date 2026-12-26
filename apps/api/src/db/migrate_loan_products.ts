import { Client } from 'pg';

async function run() {
  console.log('--- DB MIGRATION: CREATE LOAN PRODUCTS TABLE ---');
  const client = new Client({
    connectionString: 'postgresql://loanmaster:loanmaster_dev_2025@127.0.0.1:5433/loanmaster_pro'
  });

  try {
    await client.connect();
    
    // Create loan_products table
    await client.query(`
      CREATE TABLE IF NOT EXISTS loan_products (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        name VARCHAR(100) NOT NULL,
        min_principal NUMERIC(10,2) NOT NULL,
        max_principal NUMERIC(10,2) NOT NULL,
        min_term_days INT NOT NULL,
        max_term_days INT NOT NULL,
        daily_interest_rate NUMERIC(5,4) NOT NULL,
        initiation_fee_base NUMERIC(10,2) NOT NULL,
        service_fee_monthly NUMERIC(10,2) NOT NULL,
        active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      );
    `);
    console.log('Created loan_products table successfully.');

    // Add product_id column to loans table if it does not exist
    await client.query(`
      ALTER TABLE loans ADD COLUMN IF NOT EXISTS product_id UUID REFERENCES loan_products(id) ON DELETE SET NULL;
    `);
    console.log('Altered loans table to add product_id reference.');

    // Fetch all existing tenants
    const tenantsRes = await client.query('SELECT id FROM tenants');
    const tenants = tenantsRes.rows;

    for (const tenant of tenants) {
      // Check if products exist for this tenant
      const prodCheck = await client.query('SELECT id FROM loan_products WHERE tenant_id = $1', [tenant.id]);
      if (prodCheck.rowCount === 0) {
        // Seed default Product 1: PayDay Micro Loan
        await client.query(`
          INSERT INTO loan_products 
            (tenant_id, name, min_principal, max_principal, min_term_days, max_term_days, daily_interest_rate, initiation_fee_base, service_fee_monthly)
          VALUES 
            ($1, 'PayDay Micro Loan', 500.00, 8000.00, 30, 90, 0.0015, 150.00, 60.00)
        `, [tenant.id]);

        // Seed default Product 2: Multi-Month Installment
        await client.query(`
          INSERT INTO loan_products 
            (tenant_id, name, min_principal, max_principal, min_term_days, max_term_days, daily_interest_rate, initiation_fee_base, service_fee_monthly)
          VALUES 
            ($1, 'Multi-Month Installment', 2000.00, 25000.00, 60, 180, 0.0012, 250.00, 69.00)
        `, [tenant.id]);
        
        console.log(`Seeded default loan products for tenant ID: ${tenant.id}`);
      }
    }

    console.log('Successfully completed loan products database migration!');
  } catch (err) {
    console.error('Error executing migration:', err);
  } finally {
    await client.end();
  }
}

run();
