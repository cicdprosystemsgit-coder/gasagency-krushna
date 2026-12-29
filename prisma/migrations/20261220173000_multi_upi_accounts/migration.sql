-- Multi-UPI & Merchant Account Assignment for Agencies and Delivery Boys
ALTER TABLE "Agency"
  ADD COLUMN "upiFallbackToDefault" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "DeliveryRecord"
  ADD COLUMN "upiAccountId" TEXT;

ALTER TABLE "UpiPaymentRequest"
  ADD COLUMN "upiAccountId" TEXT;

CREATE TABLE "AgencyUpiAccount" (
  "id"                      TEXT NOT NULL,
  "agencyId"                TEXT NOT NULL,
  "label"                   TEXT NOT NULL,
  "upiId"                   TEXT NOT NULL,
  "merchantName"            TEXT NOT NULL,
  "provider"                TEXT NOT NULL DEFAULT 'UPI',
  "linkedPersonalAccountId" TEXT,
  "isDefault"               BOOLEAN NOT NULL DEFAULT false,
  "isActive"                BOOLEAN NOT NULL DEFAULT true,
  "notes"                   TEXT,
  "createdAt"               TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"               TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AgencyUpiAccount_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DeliveryBoyUpiAssignment" (
  "id"           TEXT NOT NULL,
  "agencyId"     TEXT NOT NULL,
  "userId"       TEXT NOT NULL,
  "upiAccountId" TEXT NOT NULL,
  "isPrimary"    BOOLEAN NOT NULL DEFAULT false,
  "assignedById" TEXT,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "DeliveryBoyUpiAssignment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AgencyUpiAccount_agencyId_upiId_key" ON "AgencyUpiAccount"("agencyId", "upiId");
CREATE INDEX "AgencyUpiAccount_agencyId_isActive_isDefault_idx" ON "AgencyUpiAccount"("agencyId", "isActive", "isDefault");

CREATE UNIQUE INDEX "DeliveryBoyUpiAssignment_userId_upiAccountId_key" ON "DeliveryBoyUpiAssignment"("userId", "upiAccountId");
CREATE INDEX "DeliveryBoyUpiAssignment_agencyId_userId_idx" ON "DeliveryBoyUpiAssignment"("agencyId", "userId");
CREATE INDEX "DeliveryBoyUpiAssignment_agencyId_upiAccountId_idx" ON "DeliveryBoyUpiAssignment"("agencyId", "upiAccountId");

CREATE INDEX "DeliveryRecord_agencyId_upiAccountId_date_idx" ON "DeliveryRecord"("agencyId", "upiAccountId", "date");
CREATE INDEX "UpiPaymentRequest_agencyId_upiAccountId_createdAt_idx" ON "UpiPaymentRequest"("agencyId", "upiAccountId", "createdAt");

ALTER TABLE "AgencyUpiAccount"
  ADD CONSTRAINT "AgencyUpiAccount_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "AgencyUpiAccount_linkedPersonalAccountId_fkey" FOREIGN KEY ("linkedPersonalAccountId") REFERENCES "PersonalAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "DeliveryBoyUpiAssignment"
  ADD CONSTRAINT "DeliveryBoyUpiAssignment_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "DeliveryBoyUpiAssignment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "DeliveryBoyUpiAssignment_upiAccountId_fkey" FOREIGN KEY ("upiAccountId") REFERENCES "AgencyUpiAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "DeliveryRecord"
  ADD CONSTRAINT "DeliveryRecord_upiAccountId_fkey" FOREIGN KEY ("upiAccountId") REFERENCES "AgencyUpiAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "UpiPaymentRequest"
  ADD CONSTRAINT "UpiPaymentRequest_upiAccountId_fkey" FOREIGN KEY ("upiAccountId") REFERENCES "AgencyUpiAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill any existing Agency.upiId into AgencyUpiAccount as the default account
INSERT INTO "AgencyUpiAccount" ("id", "agencyId", "label", "upiId", "merchantName", "provider", "isDefault", "isActive")
SELECT
  'upi_' || replace(gen_random_uuid()::text, '-', ''),
  a."id",
  COALESCE(NULLIF(trim(a."upiMerchantName"), ''), a."name", 'Primary Agency UPI'),
  lower(trim(a."upiId")),
  COALESCE(NULLIF(trim(a."upiMerchantName"), ''), a."name", 'Gas Agency'),
  'UPI',
  true,
  true
FROM "Agency" a
WHERE a."upiId" IS NOT NULL AND trim(a."upiId") <> ''
ON CONFLICT ("agencyId", "upiId") DO NOTHING;

-- Link existing UpiPaymentRequest rows to the backfilled default AgencyUpiAccount
UPDATE "UpiPaymentRequest" req
SET "upiAccountId" = acc."id"
FROM "AgencyUpiAccount" acc
WHERE req."agencyId" = acc."agencyId"
  AND lower(trim(req."upiId")) = acc."upiId"
  AND req."upiAccountId" IS NULL;

