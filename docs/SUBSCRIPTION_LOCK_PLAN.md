# Subscription Expiry → Read-Only Agency Lock

Status: implemented (see "Files" at the end). This document is the design and the rollout checklist.

## 1. Goal

When an agency's paid plan (or free trial) ends, the agency switches to **read-only mode**:

- Every user of that agency can still log in, open every page, search, filter, view and
  export their data.
- Nobody in that agency can create, edit, delete, approve or otherwise move work forward
  until the plan is renewed. Buttons that do this are disabled in the UI **and** refused on
  the server.
- Every page shows a clear banner that explains what happened, when and what to do.
- The superadmin (SYSTEM_ADMIN) has full control: lock now, unlock (for a while or for
  good), give extra days, set the grace period and write a custom message.

## 2. What existed before

| Piece | State before this work |
|---|---|
| `Agency.trialEndsAt`, `AgencySubscription.endDate/isActive` | Stored, but **nothing enforced them**. An expired agency kept full access. |
| `Agency.status = SUSPENDED/INACTIVE` | Blocks login completely. Too blunt for an unpaid bill: the agency loses sight of its own data. |
| `checkSubscriptionStatus()` | Only used to draw the billing page. |
| `/subscriptions` superadmin page | **Unreachable**: the proxy only lets SYSTEM_ADMIN into `/system-admin/*`, so it redirected to `/unauthorized`. |
| Renewal (Cashfree or superadmin) | Set `endDate = now + 1 month`, so renewing early **threw away the unused days**. |

## 3. Access states

Computed by one pure function, `computeAgencyAccess()` in `src/lib/subscription-access.ts`,
used by the server guard, the Prisma backstop, the API, the banner and the superadmin panel,
so every layer agrees.

| State | Meaning | Writes | Banner |
|---|---|---|---|
| `ACTIVE` | Paid plan or trial running, more than 7 days left (or not tracked: see 3.1) | allowed | none |
| `EXPIRING_SOON` | 7 days or fewer left | allowed | amber, dismissible for the session |
| `GRACE` | Expired, still inside the grace period (default 3 days, per agency) | allowed | orange: "read-only from <date>" |
| `LOCKED` | Expired and grace over, **or** manually locked by superadmin | **blocked** | red, on every page |

Expiry date = the later of the active paid `endDate` and `trialEndsAt`.

Superadmin override (`Agency.lockMode`):

- `AUTO` (default): state follows the dates above.
- `FORCE_LOCK`: read-only now, whatever the dates (for example a bounced payment).
- `FORCE_UNLOCK`: full access, optionally until `lockOverrideUntil` (a promise-to-pay
  extension). When that date passes the agency falls back to the automatic rules.

### 3.1 Agencies with no expiry data

Agencies created before billing existed have no subscription row and no trial date. They are
`ACTIVE` with reason `UNMANAGED` and are listed as "Not tracked" in the superadmin panel, so
deploying this feature cannot lock out a paying customer by accident. The superadmin assigns
a plan or trial to start tracking them.

## 4. Enforcement (defence in depth)

The UI is only a convenience. Anything the browser can do, a crafted request can also do,
so the server refuses writes at three layers:

1. **Guard** (`src/lib/server/guard.ts`) — `authorize()`, `getAuthorizedSession()` and
   `withRouteAuth()` refuse any call whose RBAC permission is `create`, `update` or `delete`
   (or that passes `write: true`, or any non-GET HTTP method on a route) with
   *"Your agency's subscription has expired…"*. The state is read fresh from the DB on every
   call. Covers about 240 call sites with no per-action edits.
2. **Prisma backstop** (`src/lib/server/subscription-lock-extension.ts`) — a query extension
   on the shared Prisma client refuses `create/update/upsert/delete*` on tenant data when the
   **request's** session belongs to a locked agency. Catches actions that still use bare
   `getSession()`. Requests with no session cookie (cron, Inngest, webhooks, payment
   callbacks, login) are never affected. Billing, auth, notification, audit and token tables
   are exempt so the agency can still log in, log out, read notifications and **pay**.
   Uses a 15-second in-process cache; superadmin changes clear it at once on the same
   process.
3. **Public API** (`src/app/api/v1/_middleware.ts`) — API keys and mobile JWTs get
   `403 { code: "SUBSCRIPTION_LOCKED" }` on POST/PUT/PATCH/DELETE.

Not covered by the backstop: raw SQL (`$executeRaw`). No tenant write uses it today; keep it
that way or call `assertAgencyWritable()` first.

## 5. User experience inside the agency

- `/api/session` returns `subscriptionAccess`; the dashboard layout re-checks
  `/api/subscription-access` every 2 minutes and when the tab regains focus, so an unlock or a
  payment shows up without a re-login.
- `SubscriptionBanner` sits above the content of **every** dashboard page for every role:
  - ADMIN sees **Renew now** (→ `/admin/billing`).
  - Other roles see "Ask your agency administrator to renew".
  - The superadmin's custom message is shown when set.
- `ReadOnlyEnforcer` (mounted only while locked) greys out and blocks "proceed" controls
  across all ~150 existing pages without editing each one:
  - every form submit;
  - buttons and links whose label, `title`, `aria-label` or icon means an action
    (Add, New, Create, Save, Submit, Update, Edit, Delete, Approve, Reject, Confirm, Record,
    Assign, Mark, Pay, Collect, Transfer, Upload, Import, Generate, Verify, Send…, and the
    plus, pencil, trash, save, upload icons);
  - but never navigation (sidebar, navbar, bottom bar), View, Download, Export, Print,
    Search, Filter, Cancel, Close, Back, pagination, Logout, Renew or Upgrade.
  - Escape hatches: `data-readonly="allow"` on any element (or ancestor) keeps it working;
    `data-readonly="block"` forces a block. The billing page is marked `allow`.
  - A blocked click shows a short notice that explains why.
- `useSubscriptionAccess()` lets a component read `readOnly` directly for exact control.

Anything the heuristic misses is still refused by the server (section 4); the user then sees
the lock message as the action's error.

## 6. Superadmin control (`/system-admin/subscriptions`)

- Summary cards: total, paid, on trial, **expiring in 7 days**, **in grace**, **read-only**,
  MRR, ARR.
- Filter tabs: All / Expiring / Grace / Read-only / Not tracked.
- Per agency: plan, expiry date, access badge, and a **Manage access** panel:
  - **Lock now** (read-only immediately) with an optional message to the agency.
  - **Unlock** for 3 / 7 / 15 / 30 days or until further notice.
  - **Back to automatic** (clear any override).
  - **Extend by N days** (moves the paid end date, or the trial end if there is no paid
    plan; counts from the later of today and the current end date).
  - **Grace period** days (0–30).
  - **Custom message** shown in the agency's banner.
  - Assign plan / start trial (existing actions, now stacking on remaining days).
  - History of every lock change (from the audit log).
- The same panel is on each agency's detail page.
- Every change writes an `AuditLog` entry (`SUBSCRIPTION_LOCK`, `SUBSCRIPTION_UNLOCK`,
  `SUBSCRIPTION_LOCK_AUTO`, `SUBSCRIPTION_EXTEND`, `SUBSCRIPTION_SETTINGS`).

## 7. Add-ons included

| Add-on | Why |
|---|---|
| Grace period (per agency, default 3 days) | Avoids locking an agency mid-day for a payment that is on its way. |
| Expiry reminders (Inngest, daily 9:00 IST) | In-app + push notification to ADMIN/MANAGER at 7, 3 and 1 days before expiry, at expiry (grace) and at lock. De-duplicated with `Agency.expiryNoticeKey`. |
| Renewal stacks on remaining days | Fixes the lost-days bug in Cashfree activation and `assignPlan`. |
| Payment unlocks instantly | Cashfree activation clears the cache; automatic mode follows the new end date. A manual `FORCE_LOCK` is **not** lifted by payment (the superadmin decides). |
| `/subscriptions` moved to `/system-admin/subscriptions` | The old route was unreachable (the proxy blocked it), so nothing linked to it worked; the sidebar now points to the new path. |
| Cron fallback `/api/cron/subscription-reminders` | Same job as Inngest, protected by `CRON_SECRET`, for deployments without Inngest. Safe to call repeatedly. |
| Account security (2FA), notifications, push registration, export stay usable while locked | They are not "work"; blocking them would only hurt. |
| Audit trail | Who locked/unlocked whom, when and why. |

## 8. Data model changes

Migration `20261216120000_subscription_lock`:

```prisma
enum SubscriptionLockMode { AUTO FORCE_LOCK FORCE_UNLOCK }

model Agency {
  lockMode          SubscriptionLockMode @default(AUTO)
  lockMessage       String?   // shown in the agency's banner
  lockOverrideUntil DateTime? // end of a FORCE_UNLOCK (null = indefinite)
  lockChangedAt     DateTime?
  lockChangedById   String?
  gracePeriodDays   Int       @default(3)
  expiryNoticeKey   String?   // reminder de-duplication: "<expiryISO>:<stage>"
}
```

All columns have defaults, so the migration is safe on a live database.

## 9. Rollout checklist

1. `npx prisma migrate deploy` then `npx prisma generate`.
2. Deploy the app. Existing agencies without expiry data stay `ACTIVE` ("Not tracked").
3. In `/system-admin/subscriptions`, filter **Not tracked** and assign a plan or trial to each.
4. Filter **Read-only** and **Grace** and check nobody is locked by surprise; use
   **Unlock for N days** where needed.
5. Sync Inngest so `subscription-expiry-check` is registered, or schedule
   `GET /api/cron/subscription-reminders` (Bearer `CRON_SECRET`) daily at 09:00 IST.

### Known limits / follow-ups

- Banner and notice texts are English only; add them to `messages/*` for next-intl.
- The UI enforcer is a heuristic. Pages can adopt `useSubscriptionAccess().readOnly` for exact
  control; anything it misses is still refused by the server.
- No `<Toaster />` from `sonner` is mounted in the app, so existing `toast.error(...)` calls show
  nothing. The enforcer has its own notice, but server-side lock errors in pages that rely on
  `toast` are invisible until a Toaster is mounted (pre-existing, outside this change).
- Agencies with `status = SUSPENDED/INACTIVE` are still fully blocked from login (unchanged);
  read-only mode is the softer tool for unpaid bills.

## 10. Test plan

- Unit: `tests/subscription-access.test.ts` covers every state, override expiry, grace
  boundaries and the label heuristic (`npm run test:subscription`).
- Manual, per role (ADMIN, MANAGER, STAFF, CASHIER, GODOWN_KEEPER, DELIVERY_BOY):
  1. Superadmin → Lock now. User reloads: red banner, Add/Save/Delete greyed, sidebar,
     filters, view and export still work.
  2. Call a write server action from the console / replay a request: refused with the lock
     message.
  3. `PATCH /api/v1/deliveries` with an API key: `403 SUBSCRIPTION_LOCKED`.
  4. ADMIN → Renew now → pay: banner disappears within 2 minutes or on focus.
  5. Superadmin → Unlock 7 days: full access; after 7 days, back to read-only.
  6. Set expiry to tomorrow: amber banner and a 1-day reminder notification.

## 11. Files

| File | Role |
|---|---|
| `prisma/schema.prisma`, `prisma/migrations/20261216120000_subscription_lock/` | Schema |
| `src/lib/subscription-access.ts` | Pure state machine, messages, UI label heuristic (client + server) |
| `src/lib/server/subscription-lock.ts` | Fresh + cached DB lookups, `assertAgencyWritable()` |
| `src/lib/server/subscription-lock-extension.ts` | Prisma write backstop |
| `src/lib/prisma.ts` | Installs the backstop |
| `src/lib/server/guard.ts` | Guard-level write refusal |
| `src/app/api/v1/_middleware.ts` | Public API refusal |
| `src/app/api/session/route.ts`, `src/app/api/subscription-access/route.ts` | Access state for the client |
| `src/components/subscription/*` | Provider, banner, read-only enforcer, superadmin control panel |
| `src/app/(dashboard)/layout.tsx` | Mounts banner + enforcer for every role |
| `src/app/actions/subscription.ts` | Superadmin lock/unlock/extend/settings actions |
| `src/app/(system-admin)/system-admin/subscriptions/*` | Superadmin control page |
| `src/lib/server/subscription-reminders.ts`, `src/inngest/functions.ts`, `src/app/api/cron/subscription-reminders/` | Daily expiry reminders |
| `tests/subscription-access.test.ts` | Unit tests (`npm run test:subscription`) |
| `src/lib/server/billing.ts` | Renewal stacking + cache clear |
