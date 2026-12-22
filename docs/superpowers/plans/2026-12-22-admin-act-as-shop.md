# Admin « Agir comme cette boutique » Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Let an admin with `admin.sellers.act_as` open any shop's seller space for 1 hour, do anything the owner can, with a red band, audit and seller notices.

**Architecture:** A non-system role `SELLER_SUPPORT` (same permissions as `SELLER_OWNER`, kept in sync by a trigger) is assigned to the staff user for 1 h; a normal seller_user session is issued for that scope. The principal resolver already enforces `valid_until`. Seller Center swaps cookies and shows the band.

**Tech Stack:** NestJS + pg (API), Postgres migrations, Next 16 server actions (Seller Center).

**Spec:** `docs/superpowers/specs/2026-12-22-admin-act-as-shop-design.md`

## Global Constraints

- Migration `database/migrations/000124_admin_act_as_shop.sql`, never edited once applied; the owner applies it to production.
- `SELLER_SUPPORT`: `is_system = false`, `label NULL`, `seller_id NULL` (allowed by `roles_custom_shape_check`), so login, « Changer d'espace », team list and custom-role lists never show it.
- Permission `admin.sellers.act_as` (SENSITIVE) granted to `PLATFORM_ADMIN`.
- Session length 1 hour. One open support session per staff user at a time.
- Notices to the shop through `TeamTickets.create` (STAFF side, topic `ACCOUNT`).
- FR/AR/EN copy; no deploy or push without the owner.

## Review Focus

- A support assignment must never be returned by `sellerContacts`, `listTeam`, login/space queries or custom roles lists.
- After 1 h, or after « Quitter », the seller token must be refused (401), even if the cookie remains.
- A staff user without `admin.sellers.act_as` gets 403; a non-staff gets 403.
- Ending twice, or ending an already-expired session, is harmless.
- `sellerRole` returns `OWNER` for the support role so seller screens behave as for the owner.

---

### Task 1: Migration + repository (integration-tested)

**Files:** Create `database/migrations/000124_admin_act_as_shop.sql`; modify `apps/api/src/identity/password/password-identity.ts`; test `apps/api/test/integration/password-identity.integration.test.ts` (new `describe('act as shop')`).

**Interfaces (produces, on `PasswordIdentityRepository`):**

- `startSupportSession(staffUserId: string, sellerId: string, mfa: boolean, context: AuditContext): Promise<{ accessToken: string; expiresAt: string; supportSessionId: string; endsAt: string } | null>` — null when the seller does not exist or is REJECTED.
- `endSupportSession(userId: string, sellerId: string, context: AuditContext): Promise<SupportSessionClosed | null>`
- `closeExpiredSupportSessions(): Promise<readonly SupportSessionClosed[]>`
- `type SupportSessionClosed = { id; staffUserId; staffEmail; sellerId; startedAt; endedAt; actions: readonly string[] }` (audit actions by that staff user between start and end, excluding identity.* login noise).
- `sellerRole` maps `SELLER_SUPPORT` → `'OWNER'`.

Migration: permission + grant; role `SELLER_SUPPORT`; copy SELLER_OWNER permissions; trigger keeping SELLER_SUPPORT grants equal to SELLER_OWNER's on insert/delete; table `identity.support_sessions (id uuid pk default gen_random_uuid(), staff_user_id uuid not null references identity.users, seller_id uuid not null references sellers.sellers, assignment_id uuid not null, session_id uuid not null, started_at timestamptz not null default clock_timestamp(), ends_at timestamptz not null, ended_at timestamptz)`, partial unique index on staff_user_id where ended_at is null; grants to atlas_app.

- [ ] Write failing tests: start returns a token accepted by `credentialVerifier` with SELLER scope; `sellerRole(staff, seller)` = OWNER; `listTeam(seller)` unchanged; end → verifier still verifies token claims but principal is refused (assert session `revoked_at` set and assignment revoked); closeExpired closes a session whose `ends_at` is past (set via SQL) and returns its actions; second start while open revokes the first.
- [ ] Run `test:integration` (local DB): FAIL. Implement. Run: PASS. Commit `API: act as shop (support role, sessions, migration 000124)`.

### Task 2: API endpoints + notices + expiry sweep

**Files:** `apps/api/src/identity/password/auth.controller.ts` (admin `POST api/v1/admin/sellers/:sellerId/act-as` with `@RequirePermission('admin.sellers.act_as', GLOBAL, MFA)`; seller `POST api/v1/seller/act-as/end`), `apps/api/src/main.ts` (60 s sweep calling `closeExpiredSupportSessions` then notices), notice helper sending the start / end tickets; `apps/api/test/route-access-inventory.test.ts` if it lists routes.

- [ ] Unit/route test: inventory includes both routes with their guards. Implement. `npx -y pnpm@11.19.0 -C apps/api lint typecheck test`. Commit `API: act-as endpoints, shop notices, expiry sweep`.

### Task 3: Seller Center button, cookies, band

**Files:** `apps/seller-center/src/lib/auth.ts` (calls), `src/lib/support-mode.ts` + test (pure: band text with minutes left, cookie names), `src/app/admin/sellers/[id]/page.tsx` (button), `src/app/admin/act-as-actions.ts` (start/exit server actions), `src/components/shell.tsx` (red band + « Quitter le mode »), CSS in `admin.css`.

- Start: validOrigin; keep staff token in httpOnly `atlas_admin_return` (same options as the session cookie); set `SESSION_COOKIE` to the seller token, `KIND_COOKIE` seller, display cookie `atlas_support` = `<shop name>|<endsAt>`; redirect `/`.
- Exit: call end (ignore 401), restore staff token and kind, delete support cookies, redirect to `/admin/sellers/<id>`.

- [ ] Test `support-mode.ts` first (FAIL→PASS). Implement. `pnpm -C apps/seller-center lint typecheck test`. Commit `Seller Center: « Agir comme cette boutique » with admin band`.

### Task 4: Verify + hand-off

- [ ] `pnpm verify`; final review; ask the owner to apply 000124 and approve API + vendeur deploys.
