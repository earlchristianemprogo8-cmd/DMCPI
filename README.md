# Diamond Memorial Care Plans — PHP 8 + PostgreSQL API & React Integration

This backend (`C:\laragon\www\dmcpi-api`) powers the **Diamond Memorial Care Plans, Inc.** React frontend (`PM_EARL`) using **PHP 8 + PDO (`pdo_pgsql`)** and **PostgreSQL** as the single source of truth.

## Directory Layout

- `sql/001_schema.sql` — Base PostgreSQL schema (`admin`, `agent`, `plan_category`, `plan_holder`, `beneficiary`, `plan_holder_document`, `remittance`, `payment`, `contestability_log`, `report_log`).
- `sql/002_migration_security_agent_workflow.sql` — Security, lookup rate-limit, notification, agent credentials, and audit trail migration (`lookup_attempt`, `notification`, `audit_log`, `payment.status` enum `'Pending'` & `'Rejected'`, nullable `admin_id`, `collected_by_agent_id`, `rejection_reason`, `VARCHAR(255)` bcrypt password hashes).
- `bin/migrate_and_seed.php` — Creates the PostgreSQL database (if missing), runs `001_schema.sql` + `002_migration_security_agent_workflow.sql`, and seeds realistic initial records with PHP `password_hash(..., PASSWORD_BCRYPT)` hashes.
- `includes/` — Shared `config.php`, `db.php` (`PDO` prepared statements), `auth.php` (role checks, CSRF protection, `audit_log`, `create_notification`), `ledger_logic.php` (masking, streak/contestability/lapsed state machine), `response.php`.
- `api/auth/` — `csrf.php`, `login.php`, `logout.php`, `me.php`.
- `public/` — Confidential public lookup endpoints (`search.php`, `verify.php`, `details.php`, `clear.php`).
- `admin/` — Admin-only endpoints (`dashboard.php`, `holders.php`, `holder.php`, `payments.php`, `documents.php`, `agents.php`, `plans.php`, `remittances.php`, `notifications.php`, `reports.php`).
- `agent/` — Agent-scoped endpoints (`collections.php`, `holder.php`, `collect.php`, `cancel.php`, `notifications.php`).
- `router.php` & `.htaccess` — Routes `/api/{auth,public,admin,agent}/*` cleanly.

## Setup & Migration Steps

1. Configure PostgreSQL credentials in `C:\laragon\www\dmcpi-api\.env`:
   ```env
   DB_HOST=127.0.0.1
   DB_PORT=5432
   DB_NAME=diamond_memorial_care
   DB_USER=postgres
   DB_PASS=YOUR_POSTGRES_PASSWORD
   APP_ORIGIN=http://localhost:5173
   ```

2. Run the schema, migration, and seed script:
   ```powershell
   cd C:\laragon\www\dmcpi-api
   php bin/migrate_and_seed.php
   ```
   *(Use `php bin/migrate_and_seed.php --fresh` to recreate the schema from scratch.)*

   Or run the SQL files manually with `psql`:
   ```powershell
   psql -U postgres -d diamond_memorial_care -f sql/001_schema.sql
   psql -U postgres -d diamond_memorial_care -f sql/002_migration_security_agent_workflow.sql
   ```

3. Start the PHP backend server:
   ```powershell
   cd C:\laragon\www\dmcpi-api
   php -S 127.0.0.1:8000 router.php
   ```
   *(The Vite frontend at `http://localhost:5173` automatically proxies `/api/*` to `http://127.0.0.1:8000`.)*

## Seeded Accounts

- **Admin**: `admin@diamondmemorial.ph` (or `admin`) / `admin123`
- **Field Agents** (password: `agent123`):
  - `maria.santos` (`AG-001`)
  - `r.villanueva` (`AG-002`)
  - `liza.manalo` (`AG-003`)
  - `ramon.aquino` (`AG-004`)
  - `c.bautista` (`AG-005`)

## Verification & Acceptance Test Checklist

- [ ] **Public Search Masking**: Search `"Dela"` (>= 3 chars) -> shows up to 10 masked names (`J*** R*** D*** C***`) + masked holder numbers (`DM-****-0001`).
- [ ] **Server-Side Birthdate Verification & Lockout**: Wrong birthdate returns `"Details do not match our records."`. 5 wrong attempts from the same IP for a record locks for 15 minutes (`HTTP 429`). Correct birthdate (`1985-06-12` for holder #1) reveals ONLY masked name, plan name, status (`Active`/`Lapsed`), last payment date, streak/contestability status, and next due month.
- [ ] **Session Expiry / Clear**: Leaving the verified page clears the session; verified session expires after 5 minutes.
- [ ] **Admin Usability**: Plan Holders Ledger is the first highlighted sidebar item, top-bar quick search jumps straight to any holder ledger, top-bar "Record Payment" works from any page, and notification bell polls `/api/admin/notifications` every 30s.
- [ ] **Agent Scoping**: Signing in as `maria.santos` shows ONLY holders assigned to `AG-001`; requesting another agent's holder via `/api/agent/holder?id=...` or an `/api/admin/*` endpoint returns HTTP `403`.
- [ ] **Collection -> Pending Remittance -> Approval**: Agent marks a holder as paid -> saved as `Pending` (yellow), streak does NOT change, Admin receives notification. Admin opens Pending Remittances -> accepts (requires remark if cash received differs from expected) -> creates 1 `remittance` record, sets payment to `Paid`, increments streak/contestability, and notifies Agent.
- [ ] **Rejection**: Admin rejects a pending payment with a required reason -> status becomes `Rejected` and Agent is notified with the reason.
