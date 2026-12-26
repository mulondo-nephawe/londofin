-- ============================================================
-- LOANMASTER PRO — PostgreSQL Schema
-- L700v2-First Design: every column maps to a SACRRA bureau field
-- NCR/NCA Compliant — South Africa
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- ENUM TYPES
-- ============================================================
CREATE TYPE loan_status AS ENUM ('PENDING','APPROVED','ACTIVE','ARREARS','WRITTEN_OFF','CLOSED','DECLINED');
CREATE TYPE payment_status AS ENUM ('PENDING','COLLECTED','FAILED','NSF','REVERSED','WAIVED');
CREATE TYPE dc_status AS ENUM ('NONE','APPLIED','UNDER_DC','RESTRUCTURED','CLEARED');
CREATE TYPE capital_source AS ENUM ('OWN_CAPITAL','INVESTOR','MIXED');
CREATE TYPE verification_status AS ENUM ('PENDING','VERIFIED','FAILED','EXPIRED');
CREATE TYPE mandate_status AS ENUM ('PENDING','AUTHENTICATED','ACTIVE','SUSPENDED','CANCELLED');
CREATE TYPE ncr_form_status AS ENUM ('DRAFT','READY','SUBMITTED','ACCEPTED','REJECTED');
CREATE TYPE gender AS ENUM ('M','F','U');

-- ============================================================
-- CREDITORS (Capital Buckets)
-- ============================================================
CREATE TABLE creditors (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name              VARCHAR(100) NOT NULL,
  entity_type       VARCHAR(30) DEFAULT 'INDIVIDUAL',   -- INDIVIDUAL | COMPANY | FUND
  registration_no   VARCHAR(50),
  contact_email     VARCHAR(100),
  contact_phone     VARCHAR(20),
  capital_source    capital_source DEFAULT 'INVESTOR',
  total_capital     NUMERIC(14,2) DEFAULT 0,
  deployed_capital  NUMERIC(14,2) DEFAULT 0,
  agreed_return_pct NUMERIC(5,2),                       -- annual return % agreed with investor
  bank_account_no   VARCHAR(30),
  bank_name         VARCHAR(50),
  bank_branch_code  VARCHAR(10),
  is_active         BOOLEAN DEFAULT TRUE,
  notes             TEXT,
  created_at        TIMESTAMPTZ DEFAULT NOW(),
  updated_at        TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- BORROWERS — L700v2 SC01 / SC02
-- ============================================================
CREATE TABLE borrowers (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),

  -- L700v2 SC01: Consumer Identity
  id_number           CHAR(13) UNIQUE NOT NULL,          -- SC01.ID_NUMBER
  surname             VARCHAR(50) NOT NULL,               -- SC01.SURNAME
  first_names         VARCHAR(100) NOT NULL,              -- SC01.FIRST_NAMES
  gender              gender DEFAULT 'U',                 -- SC01.GENDER
  date_of_birth       DATE,                               -- SC01.DATE_OF_BIRTH
  nationality         CHAR(2) DEFAULT 'ZA',

  -- L700v2 SC02: Contact
  mobile              VARCHAR(20),                        -- SC02.TELEPHONE
  email               VARCHAR(100),                       -- SC02.EMAIL
  province_code       CHAR(4),                            -- SC02.PROVINCE
  address_line1       VARCHAR(100),
  address_line2       VARCHAR(100),
  suburb              VARCHAR(50),
  city                VARCHAR(50),
  postal_code         VARCHAR(10),

  -- Employment (NCA S81 Affordability)
  employer_name       VARCHAR(100),
  employment_type     VARCHAR(30),                        -- PERMANENT | SELF_EMPLOYED | CONTRACT | CASUAL
  monthly_gross       NUMERIC(12,2),
  monthly_net         NUMERIC(12,2),
  monthly_expenses    NUMERIC(12,2),
  existing_debt_pm    NUMERIC(12,2) DEFAULT 0,

  -- DHA Verification
  dha_verified        BOOLEAN DEFAULT FALSE,
  dha_verified_at     TIMESTAMPTZ,
  dha_reference       VARCHAR(50),
  dha_photo_s3        TEXT,                               -- S3/MinIO key for DHA photo

  -- Biometric / Liveness
  face_match_score    NUMERIC(5,2),
  liveness_score      NUMERIC(5,2),
  deepfake_score      NUMERIC(5,2),
  selfie_s3           TEXT,                               -- S3/MinIO key for signing selfie
  id_photo_s3         TEXT,

  -- Credit Bureau
  transunion_score    SMALLINT,
  experian_score      SMALLINT,
  bureau_pulled_at    TIMESTAMPTZ,
  bureau_raw          JSONB,                              -- full bureau response

  -- Bank Statements (Netcash direct pull)
  bank_stmt_source    VARCHAR(20) DEFAULT 'NETCASH',      -- NETCASH | STITCH | PDF_UPLOAD
  bank_stmt_token     VARCHAR(100),                       -- Netcash session token (unforgeable)
  bank_stmt_at        TIMESTAMPTZ,
  bank_stmt_raw       JSONB,
  bank_stmt_fraud_ok  BOOLEAN,

  -- SACRRA / DC Status
  dc_status           dc_status DEFAULT 'NONE',           -- SC_DC.STATUS
  dc_ncrdc_ref        VARCHAR(30),
  dc_applied_at       DATE,
  sequestration       BOOLEAN DEFAULT FALSE,
  administration      BOOLEAN DEFAULT FALSE,

  -- Metadata
  created_at          TIMESTAMPTZ DEFAULT NOW(),
  updated_at          TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- LOANS — L700v2 AC01 / AC02 / AC03 / AC04
-- ============================================================
CREATE TABLE loans (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  borrower_id         UUID NOT NULL REFERENCES borrowers(id),
  creditor_id         UUID REFERENCES creditors(id),

  -- L700v2 AC01: Account Details
  loan_ref            VARCHAR(30) UNIQUE NOT NULL,        -- AC01.ACCOUNT_NUMBER
  account_type        CHAR(2) DEFAULT 'PC',               -- AC01.CREDIT_TYPE: PC=Personal Credit
  principal_amount    NUMERIC(12,2) NOT NULL,              -- AC01.CREDIT_LIMIT
  interest_rate_pa    NUMERIC(6,4) NOT NULL,               -- AC01.INTEREST_RATE (% per annum)
  term_months         SMALLINT NOT NULL,                   -- AC01.TERM
  open_date           DATE NOT NULL,                       -- AC01.OPEN_DATE
  close_date          DATE,                                -- AC01.CLOSE_DATE
  close_reason        CHAR(2),                             -- PU=Paid Up, WO=Written Off, SD=Settled Early

  -- Fees (NCA Sections 100-102)
  initiation_fee      NUMERIC(8,2),                       -- NCA S101 (max: R1207.50 for R15k loan)
  service_fee_pm      NUMERIC(6,2) DEFAULT 69.00,         -- NCA S102 (max R69/mo)
  credit_life_pm      NUMERIC(8,2),

  -- L700v2 AC02: Payment Status
  instalment_amount   NUMERIC(10,2),                       -- AC02.INSTALMENT
  payment_status_code CHAR(3) DEFAULT '000',               -- 000=Current, 030=30 days, 060=60 days, etc.
  days_in_arrears     INT DEFAULT 0,                       -- AC02.ARREARS_BUCKET

  -- L700v2 AC03: Balances
  outstanding_balance NUMERIC(12,2),                       -- AC03.CURRENT_BALANCE
  arrears_amount      NUMERIC(12,2) DEFAULT 0.00,          -- AC03.ARREARS_AMOUNT
  total_paid          NUMERIC(12,2) DEFAULT 0.00,

  -- L700v2 AC04: Collection Method
  debicheck_mandate   VARCHAR(50),                         -- AC04.MANDATE_REF (TT1)
  debit_day           SMALLINT DEFAULT 25,                 -- day of month
  bank_account_no     VARCHAR(30),
  bank_name           VARCHAR(50),
  bank_branch_code    VARCHAR(10),

  -- Decision Engine
  decision_score      SMALLINT,
  decision_reason     TEXT,
  affordability_ok    BOOLEAN,
  reckless_check      BOOLEAN DEFAULT TRUE,                -- NCA S80

  -- Contract
  contract_hash       CHAR(64),                            -- SHA256 of signed PDF
  contract_s3         TEXT,                                -- MinIO key
  contract_signed_at  TIMESTAMPTZ,
  borrower_sig_s3     TEXT,                                -- SVG signature path
  borrower_sig_ts     TIMESTAMPTZ,                         -- Timestamp of signature (NCA ECTA)
  selfie_s3           TEXT,                                -- MinIO key for signing selfie

  -- Loan purpose (NCA S93)
  loan_purpose        VARCHAR(50),
  loan_status         loan_status DEFAULT 'PENDING',

  -- Audit
  approved_by         UUID,
  disbursed_at        TIMESTAMPTZ,
  disbursement_ref    VARCHAR(50),
  created_at          TIMESTAMPTZ DEFAULT NOW(),
  updated_at          TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- PAYMENTS — Monthly L700 update driver
-- ============================================================
CREATE TABLE payments (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  loan_id         UUID NOT NULL REFERENCES loans(id),
  payment_date    DATE NOT NULL,
  amount          NUMERIC(10,2) NOT NULL,
  principal_part  NUMERIC(10,2),
  interest_part   NUMERIC(10,2),
  fee_part        NUMERIC(10,2),
  netcash_ref     VARCHAR(50),
  mandate_ref     VARCHAR(50),
  status          payment_status DEFAULT 'PENDING',
  failure_reason  VARCHAR(100),
  reversed_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- DEBICHECK MANDATES (TT1)
-- ============================================================
CREATE TABLE mandates (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  loan_id           UUID NOT NULL REFERENCES loans(id),
  borrower_id       UUID NOT NULL REFERENCES borrowers(id),
  netcash_ref       VARCHAR(50) UNIQUE,
  sarb_token        VARCHAR(100),                         -- SARB authentication token — immutable
  amount            NUMERIC(10,2) NOT NULL,
  debit_day         SMALLINT,
  bank_name         VARCHAR(50),
  account_no        VARCHAR(30),
  branch_code       VARCHAR(10),
  status            mandate_status DEFAULT 'PENDING',
  authenticated_at  TIMESTAMPTZ,
  suspended_at      TIMESTAMPTZ,
  cancelled_at      TIMESTAMPTZ,
  tamper_hash       CHAR(64),                             -- hash at authentication — change = tamper alert
  created_at        TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- NCR COMPLIANCE — Forms 39 / 40
-- ============================================================
CREATE TABLE ncr_submissions (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  form_type       VARCHAR(10) NOT NULL,                   -- FORM39 | FORM40
  period_start    DATE NOT NULL,
  period_end      DATE NOT NULL,
  status          ncr_form_status DEFAULT 'DRAFT',
  payload         JSONB NOT NULL,                         -- pre-filled form data
  submitted_at    TIMESTAMPTZ,
  ncr_reference   VARCHAR(50),
  accepted_at     TIMESTAMPTZ,
  rejection_notes TEXT,
  submitted_by    UUID,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- PAID-UP LETTERS
-- ============================================================
CREATE TABLE paidup_letters (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  loan_id         UUID NOT NULL REFERENCES loans(id),
  borrower_id     UUID NOT NULL REFERENCES borrowers(id),
  generated_at    TIMESTAMPTZ DEFAULT NOW(),
  sent_email      BOOLEAN DEFAULT FALSE,
  sent_whatsapp   BOOLEAN DEFAULT FALSE,
  pdf_s3          TEXT,
  final_receipt   VARCHAR(50)
);

-- ============================================================
-- SACRRA L700v2 EXPORTS
-- ============================================================
CREATE TABLE l700_exports (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  export_month    DATE NOT NULL,                          -- first day of month
  record_count    INT,
  file_s3         TEXT,
  file_hash       CHAR(64),
  submitted_at    TIMESTAMPTZ,
  accepted_at     TIMESTAMPTZ,
  rejection_count INT DEFAULT 0,
  rejection_log   JSONB,
  status          VARCHAR(20) DEFAULT 'GENERATED',
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- ASSURANCE ENGAGEMENT LETTERS
-- ============================================================
CREATE TABLE assurance_letters (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  financial_year  VARCHAR(10) NOT NULL,
  auditor_firm    VARCHAR(100),
  standard        VARCHAR(30) DEFAULT 'ISAE 3000',
  engagement_type VARCHAR(30) DEFAULT 'LIMITED_ASSURANCE',
  year_end_date   DATE,
  signed_date     DATE,
  nca_sections    TEXT[],
  pdf_s3          TEXT,
  is_active       BOOLEAN DEFAULT TRUE,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- FRAUD CHECKS
-- ============================================================
CREATE TABLE fraud_checks (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  borrower_id       UUID REFERENCES borrowers(id),
  loan_id           UUID REFERENCES loans(id),
  check_type        VARCHAR(30),                          -- BANK_STMT | DHA | MANDATE | LIVENESS | DEEPFAKE
  result            VARCHAR(20),                          -- PASS | FAIL | REVIEW
  score             NUMERIC(5,2),
  details           JSONB,
  checked_at        TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- AUDIT LOG — Immutable
-- ============================================================
CREATE TABLE audit_log (
  id          BIGSERIAL PRIMARY KEY,
  entity_type VARCHAR(50),
  entity_id   UUID,
  action      VARCHAR(50),
  actor_id    UUID,
  actor_ip    INET,
  before_data JSONB,
  after_data  JSONB,
  hash        CHAR(64),                                   -- SHA256(prev_hash + row data)
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- USERS (Staff / Admin)
-- ============================================================
CREATE TABLE users (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email           VARCHAR(100) UNIQUE NOT NULL,
  password_hash   TEXT NOT NULL,
  full_name       VARCHAR(100),
  role            VARCHAR(20) DEFAULT 'AGENT',            -- ADMIN | MANAGER | AGENT | CREDITOR
  creditor_id     UUID REFERENCES creditors(id),          -- if role=CREDITOR, their portal
  is_active       BOOLEAN DEFAULT TRUE,
  last_login      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- L700v2 MONTHLY EXPORT VIEW — 1-Click Bureau Report
-- ============================================================
CREATE OR REPLACE VIEW v_l700_monthly AS
SELECT
  -- Header info
  b.id_number           AS "SC01_ID_NUMBER",
  b.surname             AS "SC01_SURNAME",
  b.first_names         AS "SC01_FIRST_NAMES",
  b.gender              AS "SC01_GENDER",
  b.date_of_birth       AS "SC01_DATE_OF_BIRTH",
  b.mobile              AS "SC02_TELEPHONE",
  b.email               AS "SC02_EMAIL",
  b.province_code       AS "SC02_PROVINCE",
  b.dc_status           AS "SC_DC_STATUS",
  -- Account
  l.loan_ref            AS "AC01_ACCOUNT_NUMBER",
  l.account_type        AS "AC01_CREDIT_TYPE",
  l.principal_amount    AS "AC01_CREDIT_LIMIT",
  l.interest_rate_pa    AS "AC01_INTEREST_RATE",
  l.term_months         AS "AC01_TERM",
  l.open_date           AS "AC01_OPEN_DATE",
  l.close_date          AS "AC01_CLOSE_DATE",
  l.close_reason        AS "AC01_CLOSE_REASON",
  -- Payment Status
  l.payment_status_code AS "AC02_PAYMENT_STATUS",
  l.days_in_arrears     AS "AC02_ARREARS_BUCKET",
  l.instalment_amount   AS "AC02_INSTALMENT",
  -- Balances
  l.outstanding_balance AS "AC03_CURRENT_BALANCE",
  l.arrears_amount      AS "AC03_ARREARS_AMOUNT",
  -- Collection
  l.debicheck_mandate   AS "AC04_MANDATE_REF",
  l.bank_name           AS "AC04_BANK_NAME",
  l.bank_account_no     AS "AC04_ACCOUNT_NUMBER",
  l.bank_branch_code    AS "AC04_BRANCH_CODE"
FROM borrowers b
JOIN loans l ON b.id = l.borrower_id
WHERE l.loan_status NOT IN ('DECLINED')
ORDER BY b.surname, b.first_names;

-- ============================================================
-- INDEXES
-- ============================================================
CREATE INDEX idx_borrowers_id_number ON borrowers(id_number);
CREATE INDEX idx_loans_borrower ON loans(borrower_id);
CREATE INDEX idx_loans_status ON loans(loan_status);
CREATE INDEX idx_loans_arrears ON loans(days_in_arrears) WHERE days_in_arrears > 0;
CREATE INDEX idx_payments_loan ON payments(loan_id);
CREATE INDEX idx_payments_date ON payments(payment_date);
CREATE INDEX idx_mandates_loan ON mandates(loan_id);
CREATE INDEX idx_audit_entity ON audit_log(entity_type, entity_id);

-- ============================================================
-- SEED: Default Admin + Own Capital Creditor
-- ============================================================
INSERT INTO creditors (name, entity_type, capital_source, total_capital, agreed_return_pct)
VALUES ('Londolani Financial Services', 'COMPANY', 'OWN_CAPITAL', 800000, 0);

INSERT INTO users (email, password_hash, full_name, role)
VALUES ('admin@loanmaster.co.za', crypt('Admin@2025!', gen_salt('bf')), 'System Administrator', 'ADMIN');

NOTIFY schema_ready, 'LoanMaster Pro schema installed';
