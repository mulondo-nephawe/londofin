# LoanMaster Pro — Cursor Agent Instructions

## What This Is
A production-ready, NCR-compliant Loan & Creditors Management System for South Africa.
Built with: **Next.js 14** (web) + **Express/TypeScript** (API) + **PostgreSQL** + **Redis** + **MinIO**.

## Quick Start (Copy → Paste → Run)
```bash
# 1. Install dependencies
npm install

# 2. Start Docker services (PostgreSQL + Redis + MinIO)
docker-compose up -d

# 3. Copy env files and fill in API keys
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local

# 4. Wait 3 seconds for DB to be ready, then run the schema
sleep 3 && docker exec -i loanmaster_db psql -U loanmaster -d loanmaster_pro < scripts/init-db.sql

# 5. Start both servers
npm run dev

# API: http://localhost:3001
# Web: http://localhost:3000
# MinIO: http://localhost:9001 (admin / loanmaster_storage_2025)
```

## Default Login
- Email: `admin@loanmaster.co.za`
- Password: `Admin@2025!`

## Architecture

```
loanmaster-pro/
├── apps/
│   ├── api/          ← Express + TypeScript API
│   │   └── src/
│   │       ├── routes/       ← REST endpoints
│   │       ├── services/     ← Business logic
│   │       │   ├── contracts.ts    ← NCA contract generation + PDF
│   │       │   ├── l700.ts         ← SACRRA L700v2 export
│   │       │   ├── fraud.ts        ← Bank statement + mandate checks
│   │       │   ├── integrations.ts ← DHA + Netcash + TT1
│   │       │   ├── audit.ts        ← Immutable audit log
│   │       │   └── storage.ts      ← MinIO S3 storage
│   │       ├── middleware/   ← Auth, error handling
│   │       ├── jobs/         ← Scheduled cron jobs
│   │       └── db/           ← PostgreSQL client
│   └── web/          ← Next.js 14 frontend
│       └── src/
│           ├── app/          ← Pages (App Router)
│           ├── components/   ← UI components
│           └── lib/          ← API client, utils
├── scripts/
│   └── init-db.sql   ← Full L700v2-first PostgreSQL schema
└── docker-compose.yml
```

## Key API Endpoints

### Auth
- `POST /api/auth/login` → JWT token

### Borrowers (NCA S81)
- `GET  /api/borrowers` → list with search
- `POST /api/borrowers` → create + auto-trigger DHA verification
- `POST /api/borrowers/:id/dha` → re-verify with Home Affairs
- `POST /api/borrowers/:id/bank-statements` → pull via Netcash direct API

### Loans (NCA S93)
- `GET  /api/loans` → list with status filter
- `POST /api/loans` → create (NCA S80/S81 checks auto-applied)
- `POST /api/loans/:id/approve` → approve
- `POST /api/loans/:id/contract` → generate PDF contract
- `POST /api/loans/:id/mandate` → create TT1 DebiCheck mandate
- `POST /api/loans/:id/disburse` → disburse via EFT

### Contracts
- `POST /api/contracts/:loanId/sign` → record signature + selfie + timestamp
- `POST /api/contracts/:loanId/paidup` → generate paid-up letter

### NCR Compliance
- `GET  /api/compliance/form39/prefill` → pre-filled Form 39 data
- `POST /api/compliance/form39/:id/submit` → submit to NCR
- `GET  /api/compliance/form40/prefill` → pre-filled Form 40
- `POST /api/compliance/form40/:id/submit` → submit to NCR
- `GET  /api/compliance/paidup` → paid-up letter list

### SACRRA L700v2
- `GET  /api/l700/exports` → export history
- `POST /api/l700/generate` → generate monthly export file
- `POST /api/l700/submit/:exportId` → submit to SACRRA

### Webhooks (no auth)
- `POST /api/webhooks/netcash/payment` → payment result callback
- `POST /api/webhooks/netcash/mandate` → mandate auth callback

## Scheduled Jobs (auto-running)
| Schedule | Job |
|----------|-----|
| Daily 02:00 | Update arrears status codes, close paid-up loans |
| 1st of month 08:00 | Generate Form 40 draft |
| 28th of month 09:00 | Auto-submit Form 40 to NCR |
| 28th of month 23:00 | Generate + submit L700v2 to SACRRA |
| Daily 06:00 | Flag 150d+ arrears for write-off review |
| Every 6h | Mandate tamper integrity check |

## External API Keys Needed (in apps/api/.env)
| Service | Purpose | Where to get |
|---------|---------|--------------|
| `DHA_API_KEY` | Identity verification | https://www.dha.gov.za (NCR reg required) |
| `TRANSUNION_API_KEY` | Credit score | https://www.transunion.co.za/business |
| `EXPERIAN_API_KEY` | Credit score (backup) | https://www.experian.co.za/business |
| `NETCASH_SERVICE_KEY` | Payments + bank stmts | https://netcash.co.za |
| `NETCASH_TT1_URL` | DebiCheck mandates | Included in Netcash account |
| `SACRRA_MEMBER_CODE` | Bureau submissions | https://www.sacrra.org.za |
| `SENDGRID_API_KEY` | Email notifications | https://sendgrid.com |

## NCR Compliance Built-In
- **NCA S80** — Reckless lending check on every application
- **NCA S81** — Affordability assessment (income vs expenses vs debt)
- **NCA S93** — Full credit agreement fields + cost disclosure
- **NCA S100/S101/S102** — Rate + fee caps auto-calculated
- **NCA S125** — Paid-up letters auto-generated + bureau update queued
- **Form 39** — Quarterly statistical return, auto pre-filled
- **Form 40** — Monthly return, auto-submitted 28th each month
- **SACRRA L700v2** — Schema-first design, 1-click monthly export
- **ECTA 2002** — Electronic signatures with timestamp + hash

## Database
Schema is in `scripts/init-db.sql`. Every column is prefixed with its L700v2 field code.
The `v_l700_monthly` view generates the bureau file in one query.

## Adding New Features — Agent Instructions
When asked to extend this system:
1. Add DB columns to `scripts/init-db.sql` with L700 field code comments
2. Add API route in `apps/api/src/routes/`
3. Add service logic in `apps/api/src/services/`
4. Add page in `apps/web/src/app/`
5. Add API call in `apps/web/src/lib/api.ts`
6. Always log to `audit_log` table for NCA compliance
7. All NCA fee calculations live in `services/contracts.ts`
