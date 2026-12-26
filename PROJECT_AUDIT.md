# Project Audit: LoanMaster Pro

This audit provides a comprehensive code quality, security, and structure review of the LoanMaster Pro workspace.

## Summary
The LoanMaster Pro codebase is generally well-structured and implements NCR-compliant credit rules. However, there are significant cleanup opportunities:
1. **Protocol and Dependency Bloat**: Remove unused libraries (`drizzle-orm`, `bull`, `clsx`, `tailwind-merge`) and delete junk directories like `{apps`.
2. **Inconsistent Validation/Authentication**: Standardize input validations using schema validations (like Zod) across routes, and fix the stateless JWT authentication logic to verify user state in the database.
3. **Separation of Concerns**: Refactor database queries out of the webhooks controller into a dedicated transaction service, and deduplicate common utility routines like SA ID parsing.

---

## Findings

### 1. Dead Code
* **File Path**: `{apps/`
  * **What's wrong**: Typo-named junk directory in root containing `{web/src/{app,components,lib,hooks,types},api`.
  * **Why it matters**: Clutters root folder structure and creates developer confusion.
  * **Suggested fix**: Delete the `{apps/` directory recursively.
* **File Path**: [apps/api/src/test_flow.ts](file:///C:/Projects/loanmaster-pro/loanmaster-pro/apps/api/src/test_flow.ts)
  * **What's wrong**: Standalone testing script located directly inside the API `src` directory, not imported by the app runner.
  * **Why it matters**: Compiled into build artifacts and clutters production bundle namespace.
  * **Suggested fix**: Relocate to a dedicated test folder or delete if no longer required.

### 2. Duplicate Logic
* **File Path**: [apps/api/src/services/integrations.ts](file:///C:/Projects/loanmaster-pro/loanmaster-pro/apps/api/src/services/integrations.ts#L254) & [apps/web/src/lib/utils.ts](file:///C:/Projects/loanmaster-pro/loanmaster-pro/apps/web/src/lib/utils.ts#L27)
  * **What's wrong**: Duplicate SA ID DOB and gender parsing logic implemented independently in both frontend and backend services.
  * **Why it matters**: Violates DRY principles and requires duplicate maintenance if national ID specs/validations change.
  * **Suggested fix**: Consolidate into a shared utility file or helper function.

### 3. Inconsistent Patterns
* **File Path**: [apps/api/src/routes/borrowers.ts](file:///C:/Projects/loanmaster-pro/loanmaster-pro/apps/api/src/routes/borrowers.ts) vs [apps/api/src/routes/loans.ts](file:///C:/Projects/loanmaster-pro/loanmaster-pro/apps/api/src/routes/loans.ts)
  * **What's wrong**: Inconsistent validation middleware patterns (loans route uses `express-validator`, borrowers route uses manual checks directly on request body).
  * **Why it matters**: Lower code readability and increased risk of missing validations in newer controllers.
  * **Suggested fix**: Apply a standard validation middleware or scheme (such as Zod) consistently across all endpoints.

### 4. Outdated or Unused Dependencies
* **File Path**: [apps/api/package.json](file:///C:/Projects/loanmaster-pro/loanmaster-pro/apps/api/package.json)
  * **What's wrong**: Unused library dependencies (`drizzle-orm`, `bull`) and redundant user-land packages (`crypto` which is standard in Node.js).
  * **Why it matters**: Increases dependencies tree overhead and vulnerability surface area.
  * **Suggested fix**: Clean up unused package declarations from package dependencies.
* **File Path**: [apps/web/package.json](file:///C:/Projects/loanmaster-pro/loanmaster-pro/apps/web/package.json)
  * **What's wrong**: Unused CSS merging packages (`clsx`, `tailwind-merge`).
  * **Why it matters**: Increases frontend compile-time package footprints.
  * **Suggested fix**: Remove them from web dependencies as custom utility `cn` is implemented natively.

### 5. Security Issues
* **File Path**: [apps/api/src/middleware/auth.ts](file:///C:/Projects/loanmaster-pro/loanmaster-pro/apps/api/src/middleware/auth.ts#L9)
  * **What's wrong**: Stateless JWT verification does not fetch user records to confirm account status (active/suspended).
  * **Why it matters**: Suspended users can continue making authenticated queries until token expiration (8 hours).
  * **Suggested fix**: Query DB state or verify token status against an active sessions cache in Redis.

### 6. Broken or Fragile Code
* **File Path**: [apps/api/src/services/integrations.ts](file:///C:/Projects/loanmaster-pro/loanmaster-pro/apps/api/src/services/integrations.ts)
  * **What's wrong**: Silent mock fallback paths triggered when API keys are not detected in environment variable configs.
  * **Why it matters**: Safe for local development, but configuration mistakes in production could trigger mock fallbacks silently.
  * **Suggested fix**: Throw an explicit initialization error if missing credentials in a production environment (`NODE_ENV === 'production'`).

### 7. Structural Issues
* **File Path**: [apps/api/src/routes/webhooks.ts](file:///C:/Projects/loanmaster-pro/loanmaster-pro/apps/api/src/routes/webhooks.ts)
  * **What's wrong**: The webhooks route handles raw SQL database transactions and state updates directly in controller.
  * **Why it matters**: Breaks architecture layer separation where controllers delegate business operations to dedicated services.
  * **Suggested fix**: Relocate business queries into a payment service.
* **File Path**: [package.json](file:///C:/Projects/loanmaster-pro/loanmaster-pro/package.json#L6)
  * **What's wrong**: Workspace path references `"packages/*"` which does not exist in root directory.
  * **Why it matters**: Causes warning/error outputs during package resolution or standard installations.
  * **Suggested fix**: Remove `"packages/*"` from root package workspaces list.

---

## Safe to delete
* **Directory**: `{apps/` (complete junk directory)
* **File**: `apps/api/src/test_flow.ts` (if test execution routines are moved to root testing configs)
