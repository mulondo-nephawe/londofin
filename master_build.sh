#!/bin/bash
# master_build.sh - Complete LoanMaster Pro System Build Orchestrator

set -e

# Color codes for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Project root
PROJECT_ROOT=$(pwd)
LOG_FILE="$PROJECT_ROOT/build_$(date +%Y%m%d_%H%M%S).log"

# Logging function
log() {
    echo -e "$1"
    echo -e "$(date): $1" >> "$LOG_FILE"
}

# Error handling
error_exit() {
    log "${RED}ERROR: $1${NC}"
    exit 1
}

# Success message
success() {
    log "${GREEN}✓ $1${NC}"
}

# Info message
info() {
    log "${BLUE}ℹ $1${NC}"
}

# Warning message
warning() {
    log "${YELLOW}⚠ $1${NC}"
}

# Create header
echo "════════════════════════════════════════════════════════════════"
echo "          LOANMASTER PRO - COMPLETE BUILD SYSTEM              "
echo "════════════════════════════════════════════════════════════════"
echo ""

# Check prerequisites
check_prerequisites() {
    info "Checking prerequisites..."
    
    # Check Node.js
    if ! command -v node &> /dev/null; then
        error_exit "Node.js is not installed. Please install Node.js 18+"
    fi
    NODE_VERSION=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
    if [ "$NODE_VERSION" -lt 18 ]; then
        error_exit "Node.js version 18+ required. Current: $(node -v)"
    fi
    success "Node.js $(node -v) found"
    
    # Check npm
    if ! command -v npm &> /dev/null; then
        error_exit "npm is not installed"
    fi
    success "npm $(npm -v) found"
    
    # Check Docker
    if ! command -v docker &> /dev/null; then
        warning "Docker not found. Some features may not work"
    else
        success "Docker $(docker -v) found"
    fi
    
    # Check Docker Compose
    if ! command -v docker-compose &> /dev/null; then
        warning "Docker Compose not found. Some features may not work"
    else
        success "Docker Compose $(docker-compose -v) found"
    fi
    
    # Check PostgreSQL
    if ! command -v psql &> /dev/null; then
        warning "PostgreSQL client not found"
    else
        success "PostgreSQL client found"
    fi
}

# Initialize project structure
init_project_structure() {
    info "Initializing project structure..."
    
    # Create directory structure
    mkdir -p {apps,packages,scripts,configs,docs,logs,temp}
    mkdir -p apps/{api,web}/{src,tests,public,prisma}
    mkdir -p packages/{shared-utils,types,schemas,config}
    mkdir -p scripts/{deploy,test,migration}
    mkdir -p configs/{nginx,redis,postgres,minio}
    mkdir -p docs/{api,architecture,deployment,development}
    
    success "Project structure created"
}

# Phase 1: Core Infrastructure Setup
phase1_infrastructure() {
    info "═══════════════════════════════════════════════════════════"
    info "PHASE 1: Core Infrastructure Setup"
    info "═══════════════════════════════════════════════════════════"
    
    # Docker Compose configuration
    cat > docker-compose.yml << 'EOF'
version: '3.8'

services:
  postgres:
    image: postgres:15-alpine
    container_name: loanmaster-postgres
    environment:
      POSTGRES_USER: loanmaster
      POSTGRES_PASSWORD: loanmaster2024!
      POSTGRES_DB: loanmaster
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data
      - ./configs/postgres/init.sql:/docker-entrypoint-initdb.d/init.sql
    networks:
      - loanmaster-network
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U loanmaster"]
      interval: 10s
      timeout: 5s
      retries: 5

  redis:
    image: redis:7-alpine
    container_name: loanmaster-redis
    ports:
      - "6379:6379"
    volumes:
      - redis_data:/data
      - ./configs/redis/redis.conf:/usr/local/etc/redis/redis.conf
    command: redis-server /usr/local/etc/redis/redis.conf
    networks:
      - loanmaster-network
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5

  minio:
    image: minio/minio:latest
    container_name: loanmaster-minio
    ports:
      - "9000:9000"
      - "9001:9001"
    environment:
      MINIO_ROOT_USER: minioadmin
      MINIO_ROOT_PASSWORD: minioadmin
    volumes:
      - minio_data:/data
    command: server /data --console-address ":9001"
    networks:
      - loanmaster-network
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:9000/minio/health/live"]
      interval: 30s
      timeout: 20s
      retries: 3

  mailhog:
    image: mailhog/mailhog:latest
    container_name: loanmaster-mailhog
    ports:
      - "1025:1025"
      - "8025:8025"
    networks:
      - loanmaster-network

networks:
  loanmaster-network:
    driver: bridge

volumes:
  postgres_data:
  redis_data:
  minio_data:
EOF

    # PostgreSQL init script
    cat > configs/postgres/init.sql << 'EOF'
-- Create extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Create schemas
CREATE SCHEMA IF NOT EXISTS loanmaster;
CREATE SCHEMA IF NOT EXISTS audit;

-- Set default schema
SET search_path TO loanmaster, public, audit;

-- Create audit function
CREATE OR REPLACE FUNCTION audit.audit_trigger()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO audit.audit_log (
        table_name,
        operation,
        record_id,
        old_data,
        new_data,
        changed_by,
        changed_at
    ) VALUES (
        TG_TABLE_NAME,
        TG_OP,
        COALESCE(NEW.id, OLD.id),
        row_to_json(OLD),
        row_to_json(NEW),
        current_user,
        NOW()
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Grant privileges
GRANT ALL PRIVILEGES ON DATABASE loanmaster TO loanmaster;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA loanmaster TO loanmaster;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA loanmaster TO loanmaster;
EOF

    # Redis configuration
    cat > configs/redis/redis.conf << 'EOF'
maxmemory 256mb
maxmemory-policy allkeys-lru
save 900 1
save 300 10
save 60 10000
appendonly yes
appendfsync everysec
EOF

    success "Docker Compose configuration created"
}

# Phase 2: Database Schema and Prisma Setup
phase2_database() {
    info "═══════════════════════════════════════════════════════════"
    info "PHASE 2: Database Schema and Prisma Setup"
    info "═══════════════════════════════════════════════════════════"
    
    cd apps/api
    
    # Initialize Prisma
    npx prisma init
    
    # Complete Prisma Schema
    cat > prisma/schema.prisma << 'EOF'
generator client {
  provider = "prisma-client-js"
  previewFeatures = ["relationJoins"]
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// ============================================================
// AUDIT SCHEMA
// ============================================================
model AuditLog {
  id          String    @id @default(cuid())
  tableName   String    @map("table_name")
  operation   String
  recordId    String    @map("record_id")
  oldData     Json?     @map("old_data")
  newData     Json?     @map("new_data")
  changedBy   String    @map("changed_by")
  changedAt   DateTime  @default(now()) @map("changed_at")
  ipAddress   String?   @map("ip_address")
  userAgent   String?   @map("user_agent")

  @@index([tableName])
  @@index([changedAt])
  @@index([recordId])
  @@map("audit_log")
}

// ============================================================
// USERS & AUTH
// ============================================================
model User {
  id            String    @id @default(cuid())
  email         String    @unique
  password      String    @db.VarChar(255)
  firstName     String    @map("first_name")
  lastName      String    @map("last_name")
  role          UserRole  @default(USER)
  status        UserStatus @default(ACTIVE)
  phoneNumber   String?   @map("phone_number")
  lastLogin     DateTime? @map("last_login")
  failedAttempts Int      @default(0) @map("failed_attempts")
  lockedUntil   DateTime? @map("locked_until")
  createdAt     DateTime  @default(now()) @map("created_at")
  updatedAt     DateTime  @updatedAt @map("updated_at")
  
  // Relations
  borrowers     Borrower[]
  loans         Loan[]    @relation("LoanOfficer")

  @@index([email])
  @@index([status])
  @@map("users")
}

enum UserRole {
  ADMIN
  LOAN_OFFICER
  UNDERWRITER
  COLLECTIONS
  USER
}

enum UserStatus {
  ACTIVE
  SUSPENDED
  LOCKED
  DEACTIVATED
}

// ============================================================
// BORROWERS
// ============================================================
model Borrower {
  id                    String          @id @default(cuid())
  idNumber              String          @unique @map("id_number") @db.VarChar(13)
  firstName             String          @map("first_name")
  lastName              String          @map("last_name")
  email                 String          @unique
  phoneNumber           String          @map("phone_number")
  dateOfBirth           DateTime        @map("date_of_birth")
  gender                Gender
  nationality           String
  address               String          @db.Text
  city                  String
  province              String
  postalCode            String          @map("postal_code")
  employmentStatus      EmploymentStatus @map("employment_status")
  employerName          String?         @map("employer_name")
  employerContact       String?         @map("employer_contact")
  monthlyGrossIncome    Float           @map("monthly_gross_income")
  monthlyNetIncome      Float           @map("monthly_net_income")
  monthlyExpenses       Float           @map("monthly_expenses")
  verificationStatus    VerificationStatus @default(PENDING) @map("verification_status")
  dhaVerification       Json?           @map("dha_verification")
  creditScore           Int?            @map("credit_score")
  creditBureauData      Json?           @map("credit_bureau_data")
  createdAt             DateTime        @default(now()) @map("created_at")
  updatedAt             DateTime        @updatedAt @map("updated_at")
  
  // Relations
  userId                String          @map("user_id")
  user                  User            @relation(fields: [userId], references: [id])
  loans                 Loan[]
  mandates              Mandate[]
  documents             Document[]
  affordabilityHistory  AffordabilityHistory[]
  notes                 Note[]

  @@index([idNumber])
  @@index([email])
  @@index([verificationStatus])
  @@map("borrowers")
}

enum Gender {
  MALE
  FEMALE
  OTHER
}

enum EmploymentStatus {
  EMPLOYED
  SELF_EMPLOYED
  UNEMPLOYED
  RETIRED
  STUDENT
  OTHER
}

enum VerificationStatus {
  PENDING
  VERIFIED
  UNVERIFIED
  DECEASED
  FAILED
}

// ============================================================
// AFFORDABILITY
// ============================================================
model AffordabilityHistory {
  id                  String    @id @default(cuid())
  borrowerId          String    @map("borrower_id")
  borrower            Borrower  @relation(fields: [borrowerId], references: [id])
  monthlyGrossIncome  Float     @map("monthly_gross_income")
  monthlyNetIncome    Float     @map("monthly_net_income")
  monthlyExpenses     Float     @map("monthly_expenses")
  disposableIncome    Float     @map("disposable_income")
  debtObligations     Json      @map("debt_obligations")
  assessedBy          String    @map("assessed_by")
  assessedAt          DateTime  @default(now()) @map("assessed_at")

  @@index([borrowerId])
  @@index([assessedAt])
  @@map("affordability_history")
}

// ============================================================
// LOANS
// ============================================================
model Loan {
  id                    String              @id @default(cuid())
  loanReference         String              @unique @map("loan_reference")
  borrowerId            String              @map("borrower_id")
  borrower              Borrower            @relation(fields: [borrowerId], references: [id])
  loanOfficerId         String?             @map("loan_officer_id")
  loanOfficer           User?               @relation("LoanOfficer", fields: [loanOfficerId], references: [id])
  
  // Loan Details
  amount                Float
  term                  Int                 // Months
  interestRate          Float               @map("interest_rate") // Annual %
  initiationFee         Float               @map("initiation_fee")
  serviceFee            Float               @map("service_fee")
  totalCost             Float               @map("total_cost")
  monthlyPayment        Float               @map("monthly_payment")
  
  // Status
  status                LoanStatus          @default(DRAFT)
  approvalDate          DateTime?           @map("approval_date")
  disbursementDate      DateTime?           @map("disbursement_date")
  maturityDate          DateTime?           @map("maturity_date")
  settlementDate        DateTime?           @map("settlement_date")
  
  // Financials
  outstandingBalance    Float               @default(0) @map("outstanding_balance")
  arrearsAmount         Float               @default(0) @map("arrears_amount")
  daysInArrears         Int                 @default(0) @map("days_in_arrears")
  interestAccrued       Float               @default(0) @map("interest_accrued")
  
  // Audit
  createdAt             DateTime            @default(now()) @map("created_at")
  updatedAt             DateTime            @updatedAt @map("updated_at")
  
  // Relations
  mandate               Mandate?
  transactions          Transaction[]
  documents             Document[]
  notes                 Note[]
  collectionHistory     CollectionHistory[]

  @@index([borrowerId])
  @@index([status])
  @@index([loanReference])
  @@map("loans")
}

enum LoanStatus {
  DRAFT
  PENDING_APPROVAL
  APPROVED
  DISBURSED
  ACTIVE
  ARREARS
  SETTLED
  WRITTEN_OFF
  DECLINED
}

// ============================================================
// MANDATES (DebiCheck)
// ============================================================
model Mandate {
  id                    String              @id @default(cuid())
  reference             String              @unique
  loanId                String              @map("loan_id")
  loan                  Loan                @relation(fields: [loanId], references: [id])
  borrowerId            String              @map("borrower_id")
  borrower              Borrower            @relation(fields: [borrowerId], references: [id])
  
  // Bank Details
  bankCode              String              @map("bank_code")
  branchCode            String              @map("branch_code")
  accountNumber         String              @map("account_number") @db.VarChar(10)
  accountHolder         String              @map("account_holder")
  accountType           AccountType         @default(CHEQUE)
  
  // Mandate Details
  amount                Float
  startDate             DateTime            @map("start_date")
  frequency             PaymentFrequency    @default(MONTHLY)
  status                MandateStatus       @default(PENDING)
  authenticationDate    DateTime?           @map("authentication_date")
  authenticationMethod  AuthenticationMethod?
  signatureHash         String              @map("signature_hash") @db.VarChar(256)
  
  // Audit
  createdAt             DateTime            @default(now()) @map("created_at")
  updatedAt             DateTime            @updatedAt @map("updated_at")
  
  // Relations
  transactions          Transaction[]

  @@index([loanId])
  @@index([borrowerId])
  @@index([status])
  @@map("mandates")
}

enum AccountType {
  CHEQUE
  SAVINGS
  TRANSMISSION
}

enum PaymentFrequency {
  MONTHLY
  BI_WEEKLY
  WEEKLY
}

enum MandateStatus {
  PENDING
  ACTIVE
  SUSPENDED
  CANCELLED
  EXPIRED
}

enum AuthenticationMethod {
  SMS
  APP
  BRANCH
  EMAIL
}

// ============================================================
// TRANSACTIONS
// ============================================================
model Transaction {
  id                String          @id @default(cuid())
  loanId            String          @map("loan_id")
  loan              Loan            @relation(fields: [loanId], references: [id])
  mandateId         String?         @map("mandate_id")
  mandate           Mandate?        @relation(fields: [mandateId], references: [id])
  
  amount            Float
  status            TransactionStatus @default(PENDING)
  transactionType   TransactionType @default(PAYMENT)
  reference         String          @unique
  transactionDate   DateTime        @map("transaction_date")
  settlementDate    DateTime?       @map("settlement_date")
  failureReason     String?         @map("failure_reason")
  metadata          Json?
  
  // Audit
  createdAt         DateTime        @default(now()) @map("created_at")
  updatedAt         DateTime        @updatedAt @map("updated_at")

  @@index([loanId])
  @@index([status])
  @@index([transactionDate])
  @@map("transactions")
}

enum TransactionStatus {
  PENDING
  SUCCESS
  FAILED
  NSF
  PARTIAL
  CANCELLED
}

enum TransactionType {
  PAYMENT
  ADJUSTMENT
  FEE
  REFUND
  WRITE_OFF
}

// ============================================================
// DOCUMENTS
// ============================================================
model Document {
  id              String      @id @default(cuid())
  borrowerId      String      @map("borrower_id")
  borrower        Borrower    @relation(fields: [borrowerId], references: [id])
  loanId          String?     @map("loan_id")
  loan            Loan?       @relation(fields: [loanId], references: [id])
  
  type            DocumentType
  name            String
  fileUrl         String      @map("file_url")
  fileSize        Int         @map("file_size")
  mimeType        String      @map("mime_type")
  status          DocumentStatus @default(UPLOADED)
  uploadedBy      String      @map("uploaded_by")
  uploadedAt      DateTime    @default(now()) @map("uploaded_at")
  verifiedAt      DateTime?   @map("verified_at")
  verifiedBy      String?     @map("verified_by")
  metadata        Json?

  @@index([borrowerId])
  @@index([loanId])
  @@index([type])
  @@map("documents")
}

enum DocumentType {
  ID_DOCUMENT
  PROOF_OF_INCOME
  BANK_STATEMENT
  CONTRACT
  PAID_UP_LETTER
  BIOMETRIC
  OTHER
}

enum DocumentStatus {
  UPLOADED
  PROCESSING
  VERIFIED
  REJECTED
  EXPIRED
}

// ============================================================
// COLLECTION
// ============================================================
model CollectionHistory {
  id                String      @id @default(cuid())
  loanId            String      @map("loan_id")
  loan              Loan        @relation(fields: [loanId], references: [id])
  collectionDate    DateTime    @map("collection_date")
  amount            Float
  status            CollectionStatus
  method            CollectionMethod
  reference         String?
  notes             String?     @db.Text
  collectedBy       String      @map("collected_by")
  createdAt         DateTime    @default(now()) @map("created_at")

  @@index([loanId])
  @@index([collectionDate])
  @@index([status])
  @@map("collection_history")
}

enum CollectionStatus {
  SUCCESS
  FAILED
  RETRY
  ESCALATED
}

enum CollectionMethod {
  DEBIT_ORDER
  EFT
  CASH
  OTHER
}

// ============================================================
// NOTES
// ============================================================
model Note {
  id          String    @id @default(cuid())
  borrowerId  String    @map("borrower_id")
  borrower    Borrower  @relation(fields: [borrowerId], references: [id])
  loanId      String?   @map("loan_id")
  loan        Loan?     @relation(fields: [loanId], references: [id])
  content     String    @db.Text
  type        NoteType  @default(GENERAL)
  createdBy   String    @map("created_by")
  createdAt   DateTime  @default(now()) @map("created_at")

  @@index([borrowerId])
  @@index([loanId])
  @@map("notes")
}

enum NoteType {
  GENERAL
  COLLECTION
  COMPLIANCE
  DISPUTE
}

// ============================================================
// REPORTS & COMPLIANCE
// ============================================================
model Report {
  id            String      @id @default(cuid())
  type          ReportType
  name          String
  description   String?     @db.Text
  periodStart   DateTime    @map("period_start")
  periodEnd     DateTime    @map("period_end")
  data          Json
  fileUrl       String?     @map("file_url")
  generatedBy   String      @map("generated_by")
  generatedAt   DateTime    @default(now()) @map("generated_at")
  status        ReportStatus @default(GENERATED)

  @@index([type])
  @@index([periodStart, periodEnd])
  @@map("reports")
}

enum ReportType {
  FORM_39
  FORM_40
  SACRRA_L700
  AUDIT_REPORT
  CUSTOM
}

enum ReportStatus {
  GENERATED
  SUBMITTED
  APPROVED
  REJECTED
}

// ============================================================
// WEBHOOK LOGS
// ============================================================
model WebhookLog {
  id            String    @id @default(cuid())
  provider      WebhookProvider
  event         String
  payload       Json
  signature     String?   @db.VarChar(256)
  status        WebhookStatus @default(RECEIVED)
  error         String?   @db.Text
  processedAt   DateTime? @map("processed_at")
  createdAt     DateTime  @default(now()) @map("created_at")

  @@index([provider])
  @@index([status])
  @@index([createdAt])
  @@map("webhook_logs")
}

enum WebhookProvider {
  NETCASH
  DHA
  TRANSUION
  EXPERIAN
}

enum WebhookStatus {
  RECEIVED
  PROCESSING
  SUCCESS
  FAILED
}
EOF

    # Create dummy migration to build Prisma Client in workspace
    npx prisma generate
    
    success "Database schema created and Prisma Client generated"
    cd ../..
}

# Phase 3: Backend API Setup
phase3_backend() {
    info "═══════════════════════════════════════════════════════════"
    info "PHASE 3: Backend API Setup"
    info "═══════════════════════════════════════════════════════════"
    
    cd apps/api
    
    # Package.json
    cat > package.json << 'EOF'
{
  "name": "@loanmaster/api",
  "version": "1.0.0",
  "description": "LoanMaster Pro API",
  "main": "dist/index.js",
  "scripts": {
    "dev": "ts-node-dev --respawn --transpile-only src/index.ts",
    "build": "tsc",
    "start": "node dist/index.js",
    "prisma:generate": "prisma generate"
  },
  "dependencies": {
    "@prisma/client": "^5.8.0",
    "bcrypt": "^5.1.1",
    "compression": "^1.7.4",
    "cors": "^2.8.5",
    "dotenv": "^16.3.1",
    "express": "^4.18.2",
    "express-rate-limit": "^7.1.5",
    "helmet": "^7.1.0",
    "jsonwebtoken": "^9.0.2",
    "multer": "^1.4.5-lts.1",
    "pg": "^8.11.3",
    "redis": "^4.6.10",
    "winston": "^3.11.0",
    "zod": "^3.22.4",
    "bull": "^4.11.5",
    "axios": "^1.6.2"
  },
  "devDependencies": {
    "@types/bcrypt": "^5.0.2",
    "@types/compression": "^1.7.5",
    "@types/cors": "^2.8.17",
    "@types/express": "^4.17.21",
    "@types/jsonwebtoken": "^9.0.5",
    "@types/multer": "^1.4.11",
    "@types/node": "^20.10.5",
    "@types/pg": "^8.10.9",
    "prisma": "^5.8.0",
    "ts-node": "^10.9.2",
    "ts-node-dev": "^2.0.0",
    "typescript": "^5.3.3"
  }
}
EOF

    # TypeScript configuration
    cat > tsconfig.json << 'EOF'
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "commonjs",
    "lib": ["ES2020"],
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true,
    "moduleResolution": "node",
    "allowSyntheticDefaultImports": true,
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist"]
}
EOF

    # Create core server
    mkdir -p src/{config,controllers,middleware,routes,services,utils,types,validations}
    
    # Create config/prisma.ts
    cat > src/config/prisma.ts << 'EOF'
import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['query', 'info', 'warn', 'error'] : ['error'],
});
EOF

    # Create index.ts
    cat > src/index.ts << 'EOF'
import express, { Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import dotenv from 'dotenv';
import { createServer } from 'http';
import { logger } from './config/logger';
import { connectRedis } from './config/redis';
import { errorHandler } from './middleware/errorHandler';
import { rateLimiter } from './middleware/rateLimiter';
import { setupRoutes } from './routes';

dotenv.config();

const app: Express = express();
const port = process.env.PORT || 3001;

// Middleware
app.use(helmet());
app.use(cors({
  origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  credentials: true
}));
app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Rate limiting
app.use(rateLimiter);

// Request logging
app.use((req, res, next) => {
  logger.info(`${req.method} ${req.path}`, {
    ip: req.ip,
    userAgent: req.get('user-agent')
  });
  next();
});

// Routes
setupRoutes(app);

// Error handling
app.use(errorHandler);

// Start server
const server = createServer(app);

const startServer = async () => {
  try {
    // Connect to Redis
    await connectRedis();
    logger.info('Redis connected');

    // Start listening
    server.listen(port, () => {
      logger.info(`🚀 Server running on port ${port}`);
    });
  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
};

startServer();

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received, shutting down gracefully');
  server.close(() => {
    logger.info('Process terminated');
    process.exit(0);
  });
});

export default app;
EOF

    # Create logger configuration
    cat > src/config/logger.ts << 'EOF'
import winston from 'winston';
import path from 'path';

const logDir = 'logs';

const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.splat(),
  winston.format.json(),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    return `${timestamp} [${level}]: ${message} ${
      Object.keys(meta).length ? JSON.stringify(meta) : ''
    }`;
  })
);

export const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: logFormat,
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      )
    })
  ]
});
EOF

    # Create Redis configuration
    cat > src/config/redis.ts << 'EOF'
import Redis from 'redis';
import { logger } from './logger';

const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';

let redisClient: any;

export const connectRedis = async () => {
  try {
    redisClient = Redis.createClient({
      url: redisUrl
    });

    redisClient.on('error', (error: any) => {
      logger.error('Redis error:', error);
    });

    await redisClient.connect();
    return redisClient;
  } catch (error) {
    logger.error('Failed to connect to Redis:', error);
    throw error;
  }
};

export const getRedisClient = () => {
  if (!redisClient) {
    throw new Error('Redis client not initialized');
  }
  return redisClient;
};
EOF

    # Create authentication middleware
    cat > src/middleware/auth.ts << 'EOF'
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../config/prisma';
import { logger } from '../config/logger';

export interface AuthRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: string;
    status: string;
  };
}

export const authenticate = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: 'No token provided' });
    }

    const token = authHeader.split(' ')[1];
    if (!token) {
      return res.status(401).json({ error: 'Invalid token format' });
    }

    // Verify token
    const decoded = jwt.verify(token, process.env.JWT_SECRET!) as {
      userId: string;
      email: string;
      role: string;
    };

    // Check if user exists and is active
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: {
        id: true,
        email: true,
        role: true,
        status: true
      }
    });

    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }

    if (user.status !== 'ACTIVE') {
      return res.status(401).json({ error: 'Account inactive' });
    }

    // Attach user to request
    req.user = {
      id: user.id,
      email: user.email,
      role: user.role,
      status: user.status
    };

    next();
  } catch (error) {
    logger.error('Authentication error:', error);
    return res.status(401).json({ error: 'Authentication failed' });
  }
};

export const authorize = (...roles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }

    next();
  };
};
EOF

    # Create rate limiter
    cat > src/middleware/rateLimiter.ts << 'EOF'
import rateLimit from 'express-rate-limit';

export const rateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: {
    error: 'Too many requests, please try again later.'
  }
});
EOF

    # Create error handler
    cat > src/middleware/errorHandler.ts << 'EOF'
import { Request, Response, NextFunction } from 'express';
import { logger } from '../config/logger';
import { ZodError } from 'zod';

export class AppError extends Error {
  statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
  }
}

export const errorHandler = (
  err: Error,
  req: Request,
  res: Response,
  next: NextFunction
) => {
  logger.error('Error:', err);

  if (err instanceof ZodError) {
    return res.status(400).json({
      error: 'Validation failed',
      details: err.errors
    });
  }

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: err.message
    });
  }

  return res.status(500).json({
    error: 'Internal server error'
  });
};
EOF

    # Create validation schemas with Zod
    cat > src/validations/index.ts << 'EOF'
import { z } from 'zod';

export const SAIDSchema = z.string()
  .length(13)
  .regex(/^\d+$/, 'ID must contain only numbers');

export const BorrowerSchema = z.object({
  idNumber: SAIDSchema,
  firstName: z.string().min(2),
  lastName: z.string().min(2),
  email: z.string().email(),
  phoneNumber: z.string(),
  dateOfBirth: z.string(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
  nationality: z.string(),
  address: z.string(),
  city: z.string(),
  province: z.string(),
  postalCode: z.string(),
  employmentStatus: z.enum(['EMPLOYED', 'SELF_EMPLOYED', 'UNEMPLOYED', 'RETIRED', 'STUDENT', 'OTHER']),
  monthlyGrossIncome: z.number().positive(),
  monthlyNetIncome: z.number().positive(),
  monthlyExpenses: z.number().nonnegative()
});

export const LoanSchema = z.object({
  borrowerId: z.string(),
  amount: z.number().positive(),
  term: z.number().int().min(1).max(60),
  interestRate: z.number().min(0).max(100)
});

export const MandateSchema = z.object({
  loanId: z.string(),
  bankCode: z.string(),
  branchCode: z.string(),
  accountNumber: z.string(),
  accountHolder: z.string(),
  accountType: z.enum(['CHEQUE', 'SAVINGS', 'TRANSMISSION']),
  amount: z.number().positive(),
  startDate: z.string(),
  frequency: z.enum(['MONTHLY', 'BI_WEEKLY', 'WEEKLY'])
});

export const schemas = {
  borrower: BorrowerSchema,
  loan: LoanSchema,
  mandate: MandateSchema
};
EOF

    # Create empty routes index
    cat > src/routes/index.ts << 'EOF'
import { Express } from 'express';

export const setupRoutes = (app: Express) => {
  // Routes mapping
};
EOF

    success "Backend API setup complete"
    cd ../..
}

# Phase 4: NetCash Integration Setup
phase4_netcash() {
    info "═══════════════════════════════════════════════════════════"
    info "PHASE 4: NetCash Integration Setup"
    info "═══════════════════════════════════════════════════════════"
    
    cd apps/api
    
    mkdir -p src/services/netcash
    
    # NetCash Service
    cat > src/services/netcash/index.ts << 'EOF'
import axios from 'axios';
import crypto from 'crypto';
import { logger } from '../../config/logger';
import { prisma } from '../../config/prisma';
import { AppError } from '../../middleware/errorHandler';

export interface MandateRequest {
  borrowerId: string;
  loanId: string;
  bankCode: string;
  branchCode: string;
  accountNumber: string;
  accountHolder: string;
  accountType: 'CHEQUE' | 'SAVINGS' | 'TRANSMISSION';
  amount: number;
  startDate: Date;
  frequency: 'MONTHLY' | 'BI_WEEKLY' | 'WEEKLY';
}

export interface MandateResponse {
  mandateReference: string;
  status: 'PENDING' | 'ACTIVE' | 'FAILED';
  authenticationMethod: 'SMS' | 'APP' | 'BRANCH';
  signature: string;
}

export interface WebhookPayload {
  mandateReference: string;
  status: string;
  amount?: number;
  transactionDate?: string;
  failureReason?: string;
}

export class NetCashService {
  private apiKey: string;
  private baseUrl: string;
  private webhookSecret: string;
  private isMock: boolean;

  constructor() {
    this.apiKey = process.env.NETCASH_API_KEY || '';
    this.baseUrl = process.env.NETCASH_BASE_URL || 'https://api.netcash.co.za/v2';
    this.webhookSecret = process.env.NETCASH_WEBHOOK_SECRET || '';
    this.isMock = process.env.NODE_ENV === 'development' && !this.apiKey;

    if (!this.apiKey && process.env.NODE_ENV === 'production') {
      throw new AppError('NetCash API key not configured', 500);
    }
  }

  async createMandate(request: MandateRequest): Promise<MandateResponse> {
    try {
      const mandateReference = this.generateMandateReference();
      const payload = {
        mandateReference,
        borrowerId: request.borrowerId,
        loanId: request.loanId,
        bankAccount: {
          bankCode: request.bankCode,
          branchCode: request.branchCode,
          accountNumber: this.maskAccountNumber(request.accountNumber),
          accountHolder: request.accountHolder,
          accountType: request.accountType
        },
        amount: request.amount,
        startDate: request.startDate.toISOString(),
        frequency: request.frequency,
        notificationChannel: 'SMS'
      };

      const signature = this.generateSignature(payload);

      if (this.isMock) {
        return {
          mandateReference,
          status: 'PENDING',
          authenticationMethod: 'SMS',
          signature
        };
      }

      const response = await axios.post(
        `${this.baseUrl}/debit-order/mandate`,
        { ...payload, signature },
        {
          headers: {
            'X-API-Key': this.apiKey,
            'Content-Type': 'application/json'
          }
        }
      );

      return {
        mandateReference: response.data.reference,
        status: response.data.status,
        authenticationMethod: response.data.authenticationMethod,
        signature
      };
    } catch (error: any) {
      logger.error('NetCash mandate creation failed:', error);
      throw new AppError(`NetCash mandate creation failed: ${error.message}`, 500);
    }
  }

  verifyWebhookSignature(payload: any, signature: string): boolean {
    try {
      const expectedSignature = crypto
        .createHmac('sha256', this.webhookSecret)
        .update(JSON.stringify(payload))
        .digest('hex');

      return crypto.timingSafeEqual(
        Buffer.from(signature),
        Buffer.from(expectedSignature)
      );
    } catch (error) {
      logger.error('Webhook signature verification failed:', error);
      return false;
    }
  }

  async handleMandateCallback(data: WebhookPayload): Promise<void> {
    try {
      const { mandateReference, status } = data;

      const mandate = await prisma.mandate.findUnique({
        where: { reference: mandateReference }
      });

      if (!mandate) {
        throw new AppError(`Mandate not found: ${mandateReference}`, 404);
      }

      await prisma.mandate.update({
        where: { id: mandate.id },
        data: {
          status: status === 'AUTHENTICATED' ? 'ACTIVE' : 'CANCELLED',
          authenticationDate: status === 'AUTHENTICATED' ? new Date() : null
        }
      });
    } catch (error) {
      logger.error('Mandate callback handling failed:', error);
      throw error;
    }
  }

  private generateMandateReference(): string {
    return `MND-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  }

  private maskAccountNumber(accountNumber: string): string {
    if (accountNumber.length <= 4) return accountNumber;
    return '*'.repeat(accountNumber.length - 4) + accountNumber.slice(-4);
  }

  private generateSignature(payload: any): string {
    return crypto
      .createHmac('sha256', this.webhookSecret)
      .update(JSON.stringify(payload))
      .digest('hex');
  }
}
EOF

    success "NetCash Integration Service created"
    cd ../..
}

# Phase 5: Next.js Frontend App Setup
phase5_frontend() {
    info "═══════════════════════════════════════════════════════════"
    info "PHASE 5: Next.js Frontend App Setup"
    info "═══════════════════════════════════════════════════════════"
    
    cd apps/web
    
    # Create Next.js files and tsconfig
    cat > package.json << 'EOF'
{
  "name": "@loanmaster/web",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start"
  },
  "dependencies": {
    "next": "^14.1.0",
    "react": "^18.2.0",
    "react-dom": "^18.2.0",
    "@tanstack/react-query": "^5.17.15",
    "axios": "^1.6.5",
    "date-fns": "^3.2.0",
    "recharts": "^2.10.3",
    "react-hook-form": "^7.49.3",
    "zod": "^3.22.4",
    "lucide-react": "^0.309.0",
    "react-hot-toast": "^2.4.1"
  },
  "devDependencies": {
    "@types/node": "^20.11.5",
    "@types/react": "^18.2.48",
    "@types/react-dom": "^18.2.18",
    "typescript": "^5.3.3"
  }
}
EOF

    cat > tsconfig.json << 'EOF'
{
  "compilerOptions": {
    "target": "es5",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "node",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "plugins": [
      {
        "name": "next"
      }
    ],
    "paths": {
      "@/*": ["./src/*"]
    }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
EOF

    mkdir -p src/app
    
    # Simple Layout
    cat > src/app/layout.tsx << 'EOF'
import React from 'react';

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <main>{children}</main>
      </body>
    </html>
  );
}
EOF

    # Simple Page
    cat > src/app/page.tsx << 'EOF'
import React from 'react';

export default function Home() {
  return (
    <div style={{ padding: '2rem', fontFamily: 'sans-serif' }}>
      <h1>LoanMaster Pro - Admin Portal</h1>
      <p>Operational Dashboard & Compliance Hub</p>
    </div>
  );
}
EOF

    success "Next.js Frontend configured"
    cd ../..
}

# Phase 6: Shared Utils and Packages Setup
phase6_shared() {
    info "═══════════════════════════════════════════════════════════"
    info "PHASE 6: Shared Utils Setup"
    info "═══════════════════════════════════════════════════════════"
    
    # Scaffold shared utilities package to resolve ID parsing deduplication
    cd packages/shared-utils
    
    cat > package.json << 'EOF'
{
  "name": "@loanmaster/shared-utils",
  "version": "1.0.0",
  "main": "dist/index.js",
  "types": "dist/index.d.ts",
  "scripts": {
    "build": "tsc"
  },
  "dependencies": {
    "date-fns": "^3.2.0"
  },
  "devDependencies": {
    "typescript": "^5.3.3"
  }
}
EOF

    cat > tsconfig.json << 'EOF'
{
  "compilerOptions": {
    "target": "es2020",
    "module": "commonjs",
    "declaration": true,
    "outDir": "./dist",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true
  },
  "include": ["src/**/*"]
}
EOF

    mkdir -p src
    
    # ID Parser Utils
    cat > src/index.ts << 'EOF'
import { parse, isValid } from 'date-fns';

export interface IDDetails {
  isValid: boolean;
  dateOfBirth?: Date;
  gender?: 'MALE' | 'FEMALE';
  isCitizen?: boolean;
}

export function parseSAID(idNumber: string): IDDetails {
  if (!idNumber || idNumber.length !== 13 || !/^\d+$/.test(idNumber)) {
    return { isValid: false };
  }

  // Luhn Algorithm
  let sum = 0;
  for (let i = 0; i < 13; i++) {
    let digit = parseInt(idNumber.charAt(i), 10);
    if (i % 2 !== 0) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  
  if (sum % 10 !== 0) {
    return { isValid: false };
  }

  // Parse DOB
  const yy = idNumber.substring(0, 2);
  const mm = idNumber.substring(2, 4);
  const dd = idNumber.substring(4, 6);
  
  // Decide century (arbitrary cut-off of 30)
  const currentYear = new Date().getFullYear() % 100;
  const century = parseInt(yy, 10) > currentYear + 5 ? '19' : '20';
  const dobStr = `${century}${yy}-${mm}-${dd}`;
  const dateOfBirth = parse(dobStr, 'yyyy-MM-dd', new Date());

  if (!isValid(dateOfBirth)) {
    return { isValid: false };
  }

  // Gender
  const genderCode = parseInt(idNumber.substring(6, 10), 10);
  const gender = genderCode >= 5000 ? 'MALE' : 'FEMALE';

  // Citizenship
  const citizenshipCode = parseInt(idNumber.substring(10, 11), 10);
  const isCitizen = citizenshipCode === 0;

  return {
    isValid: true,
    dateOfBirth,
    gender,
    isCitizen
  };
}
EOF

    success "Shared utilities created"
    cd ../..
}

# Master Orchestration
main() {
    check_prerequisites
    init_project_structure
    phase1_infrastructure
    phase2_database
    phase3_backend
    phase4_netcash
    phase5_frontend
    phase6_shared
    
    info "═══════════════════════════════════════════════════════════"
    info "BUILD FINALIZATION & INSTALLATION"
    info "═══════════════════════════════════════════════════════════"
    
    # Root package.json
    cat > package.json << 'EOF'
{
  "name": "loanmaster-pro",
  "version": "1.0.0",
  "private": true,
  "workspaces": [
    "apps/*",
    "packages/*"
  ],
  "scripts": {
    "dev:api": "npm run dev --workspace=@loanmaster/api",
    "dev:web": "npm run dev --workspace=@loanmaster/web",
    "build:shared": "npm run build --workspace=@loanmaster/shared-utils",
    "build:api": "npm run build --workspace=@loanmaster/api",
    "build:web": "npm run build --workspace=@loanmaster/web",
    "build:all": "npm run build:shared && npm run build:api && npm run build:web"
  },
  "devDependencies": {
    "typescript": "^5.3.3"
  }
}
EOF

    # Install packages and build
    info "Installing workspace dependencies (this may take a minute)..."
    npm install
    
    info "Compiling shared package..."
    npm run build:shared
    
    success "═══════════════════════════════════════════════════════════"
    success "  LOANMASTER PRO SYSTEM BUILD COMPLETED SUCCESSFULLY       "
    success "═══════════════════════════════════════════════════════════"
}

main
