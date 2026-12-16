-- Subscription expiry read-only lock (docs/SUBSCRIPTION_LOCK_PLAN.md)
CREATE TYPE "SubscriptionLockMode" AS ENUM ('AUTO', 'FORCE_LOCK', 'FORCE_UNLOCK');

ALTER TABLE "Agency"
  ADD COLUMN "lockMode"          "SubscriptionLockMode" NOT NULL DEFAULT 'AUTO',
  ADD COLUMN "lockMessage"       TEXT,
  ADD COLUMN "lockOverrideUntil" TIMESTAMP(3),
  ADD COLUMN "lockChangedAt"     TIMESTAMP(3),
  ADD COLUMN "lockChangedById"   TEXT,
  ADD COLUMN "gracePeriodDays"   INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN "expiryNoticeKey"   TEXT;
