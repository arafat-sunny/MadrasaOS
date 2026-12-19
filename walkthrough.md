# Security Summary

MadrasaOS (`my-madrasa-os-bd`) enforces strict multi-tenant data isolation, immutable financial auditing, role-based access control (RBAC), and safe offline caching across its React/TypeScript frontend, Express REST API, Firebase Authentication, and Cloud Firestore database.

## Key Security Controls

- **Multi-Tenant Isolation & Firestore Rules**: Every tenant document and subcollection under `/tenants/{tenantId}/*` enforces `tenantId` matching, active account status (`isActiveAccount()`), and verified authentication (`isVerified()`). Cross-tenant reads and writes are rejected in both Firestore Rules and Express middleware (`resolveTenantContext` blocks mismatched `x-tenant-id` headers and body payloads with `403`).
- **Financial Immutability & Audit Trails**: Completed financial records (`finance`, `finance_accounts`, `finance_transfers`, `student_fees`, `fee_payments`, `donations`, `payroll_records`) explicitly enforce `allow delete: if false;` in `firestore.rules`. Corrections to posted vouchers use atomic reversing transactions (`isReversed: true`, `reversedByTxId`, `reversalOfTxId`, `reversalReason`) so ledger history cannot be silently erased, while summary calculations exclude reversed pairs to prevent inflated totals.
- **Strict Payroll & Salary RBAC**: `salary_structures` and `payroll_records` are restricted exclusively to `isTenantFinance(tenantId) || isTenantAdmin(tenantId)`. Teaching (`ustad`), clerical (`katib`), student, and guardian accounts are denied access at both rule and UI/report layers.
- **Server-Side Financial & API Hardening**: `POST /api/tenants/:tenantId/finance/validate-transaction` and `POST /api/tenants/:tenantId/finance/summary` enforce Firebase ID token verification, tenant context checks, role checks (`muhasib`/finance allowed, `ustad` denied with `403`), cross-tenant array stripping, and strict bounds validation (positive amounts, distinct transfer accounts, sufficient balance, partial fee overpayment rejection, double-reversal rejection). Sliding-window rate limiting protects API endpoints, and public forms use honeypots plus burst limits.
- **PWA Offline & Cache Safety**: `vite.config.ts` configures Workbox with `navigateFallback: '/offline.html'` (denylisting `/^\/api\//`) and explicit `NetworkOnly` runtime caching rules for `/^\/api\/.*/i`, `https://identitytoolkit.googleapis.com/.*`, `https://securetoken.googleapis.com/.*`, and `https://firestore.googleapis.com/.*`. Authenticated ERP, student, staff, and financial payloads are never written to the Service Worker HTTP cache.
- **Dependency Audit (`bun audit`)**: 0 critical and 0 high vulnerabilities in production dependencies. Four moderate transitive dev-only advisories exist in `glob@11.1.0` and `minimatch` via build/lint tooling (`vite-plugin-pwa > workbox-build > glob` and `eslint > @eslint/config-array`).

## Backup & Recovery Readiness

- Firestore supports scheduled automated exports and point-in-time recovery (PITR) at the Google Cloud project level.
- Tenant administrators can export all 12 operational and financial reports as CSV or printable PDF directly from the Reports Center.
- Immutable reversal records and persistent `audit_logs` maintain chronological accountability for every critical administrative, RBAC, CMS, and financial change.

## PoC Verification

- `npx eslint firestore.rules`: **Passed** (exit code `0`, 0 errors, 0 warnings).
- `MADRASAOS_TEST_MODE=1 npx tsx tests/security-isolation.test.ts`: **Passed** (exit code `0`):
  - All 12 core security, multi-tenant isolation, RBAC, rate-limiting, audit redaction, SEO, inquiry honeypot, CMS publish authorization, and Stage 4 ERP exam/routine checks passed.
  - Public admission validation checks (honeypot, missing phone, valid payload) passed.
  - Stage 5 checks passed: `/api/health` runtime metrics (`my-madrasa-os-bd`), `/api/plans` 4-tier non-billing catalog (`free`, `basic`, `standard`, `premium`), Firestore Rules immutability & payroll RBAC assertions, `computeFinancialSummary` & `validateFinanceOperation` unit assertions, finance API RBAC/cross-tenant stripping/overpayment rejection, and PWA `offline.html` + Workbox `NetworkOnly` checks.
- Production build (`compile_applet`) and TypeScript check (`lint_applet`): Re-verified after resolving missing `Trash2` import in `MadrasaAdmin.tsx` and `Student.presentAddress` property in `ErpReportsCenter.tsx`.
