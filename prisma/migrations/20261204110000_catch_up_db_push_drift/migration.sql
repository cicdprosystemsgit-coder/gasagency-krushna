-- Catch-up: objects that schema.prisma has had for a while but no migration created
-- (they were added to local databases with `prisma db push`). `prisma migrate deploy` —
-- what deploy.sh runs — therefore never created them, and the Phase 3 migrations after this
-- one reference them.
--
-- Purely additive and idempotent: on a database that already has these objects (db push)
-- every statement is a no-op; on one built only from migrations they are created.
-- Generated with `prisma migrate diff` (migrations-only DB → schema.prisma), then made
-- idempotent (IF NOT EXISTS / duplicate_object guards).

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "CylinderClosingStatus" AS ENUM ('PENDING', 'SUBMITTED_TO_GODOWN', 'VERIFIED_BY_GODOWN', 'CONFIRMED');
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "CylinderFlowType" AS ENUM ('NORMAL', 'UNSOLD_FILLED_RETURN', 'NO_EMPTY_NC', 'EXTRA_EMPTY_RECOVERY', 'DAMAGED_LEAKAGE', 'SWAPPED_PRODUCT', 'SHORTAGE_MISSING');
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

-- AlterTable
ALTER TABLE "CreditLedgerEntry" ADD COLUMN IF NOT EXISTS "deliveryRecordId" TEXT;

-- AlterTable
ALTER TABLE "DailyClosing" ADD COLUMN IF NOT EXISTS "cashierNotes" TEXT,
ADD COLUMN IF NOT EXISTS "cashierStatus" TEXT NOT NULL DEFAULT 'PENDING',
ADD COLUMN IF NOT EXISTS "cashierVerifiedAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "cashierVerifiedById" TEXT,
ADD COLUMN IF NOT EXISTS "onlineBreakdown" JSONB DEFAULT '[]',
ADD COLUMN IF NOT EXISTS "pendingAmount" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "DailyClosingEmployee" ADD COLUMN IF NOT EXISTS "cashierEdited" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "cashierNotes" TEXT,
ADD COLUMN IF NOT EXISTS "cashierVerified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "cashierVerifiedAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "cashierVerifiedById" TEXT,
ADD COLUMN IF NOT EXISTS "onlineBreakdown" JSONB DEFAULT '[]',
ADD COLUMN IF NOT EXISTS "pendingAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "pendingDetails" JSONB DEFAULT '[]';

-- AlterTable
ALTER TABLE "DeliveryCountRequest" ADD COLUMN IF NOT EXISTS "isDirectFill" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "tripLogId" TEXT,
ADD COLUMN IF NOT EXISTS "tripNumber" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "DeliveryRecord" ADD COLUMN IF NOT EXISTS "extraCharges" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "partialCollectionMode" TEXT,
ADD COLUMN IF NOT EXISTS "pendingAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "tripLogId" TEXT;

-- AlterTable
ALTER TABLE "VehicleTripLog" ADD COLUMN IF NOT EXISTS "deliveryRequestId" TEXT,
ADD COLUMN IF NOT EXISTS "tripNumber" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE IF NOT EXISTS "UserPermission" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "isAllowed" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserPermission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "CylinderClosing" (
    "id" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "dateKey" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "deliveryBoyId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "tripNumber" INTEGER NOT NULL DEFAULT 1,
    "tripLogId" TEXT,
    "tripLogIds" JSONB NOT NULL DEFAULT '[]',
    "totalLoaded" INTEGER NOT NULL DEFAULT 0,
    "totalDelivered" INTEGER NOT NULL DEFAULT 0,
    "totalPending" INTEGER NOT NULL DEFAULT 0,
    "totalFilledReturned" INTEGER NOT NULL DEFAULT 0,
    "totalEmptyReturned" INTEGER NOT NULL DEFAULT 0,
    "totalDamaged" INTEGER NOT NULL DEFAULT 0,
    "filledVariance" INTEGER NOT NULL DEFAULT 0,
    "emptyVariance" INTEGER NOT NULL DEFAULT 0,
    "status" "CylinderClosingStatus" NOT NULL DEFAULT 'SUBMITTED_TO_GODOWN',
    "deliveryBoyNotes" TEXT,
    "submittedAt" TIMESTAMP(3),
    "godownKeeperId" TEXT,
    "godownNotes" TEXT,
    "godownVerifiedAt" TIMESTAMP(3),
    "confirmedById" TEXT,
    "confirmedByRole" TEXT,
    "adminManagerNotes" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "lastEditedById" TEXT,
    "lastEditedByRole" TEXT,
    "lastEditedAt" TIMESTAMP(3),
    "syncedToTripLogs" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CylinderClosing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "CylinderClosingItem" (
    "id" TEXT NOT NULL,
    "closingId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "loadedQty" INTEGER NOT NULL DEFAULT 0,
    "deliveredQty" INTEGER NOT NULL DEFAULT 0,
    "pendingQty" INTEGER NOT NULL DEFAULT 0,
    "expectedEmptyQty" INTEGER NOT NULL DEFAULT 0,
    "filledReturnQty" INTEGER NOT NULL DEFAULT 0,
    "emptyReturnQty" INTEGER NOT NULL DEFAULT 0,
    "damagedQty" INTEGER NOT NULL DEFAULT 0,
    "flowType" "CylinderFlowType" NOT NULL DEFAULT 'NORMAL',
    "itemNotes" TEXT,
    "verifiedFilledQty" INTEGER NOT NULL DEFAULT 0,
    "verifiedEmptyQty" INTEGER NOT NULL DEFAULT 0,
    "verifiedDamagedQty" INTEGER NOT NULL DEFAULT 0,
    "isVerifiedByGodown" BOOLEAN NOT NULL DEFAULT false,
    "verifiedById" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "godownItemNotes" TEXT,
    "finalFilledQty" INTEGER NOT NULL DEFAULT 0,
    "finalEmptyQty" INTEGER NOT NULL DEFAULT 0,
    "finalDamagedQty" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CylinderClosingItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "GodownDayEndReport" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "dateKey" TEXT NOT NULL,
    "entries" JSONB NOT NULL DEFAULT '[]',
    "systemSnapshot" JSONB NOT NULL DEFAULT '[]',
    "totalDeclaredFilled" INTEGER NOT NULL DEFAULT 0,
    "totalDeclaredEmpty" INTEGER NOT NULL DEFAULT 0,
    "totalDeclaredDamaged" INTEGER NOT NULL DEFAULT 0,
    "godownFilledTotal" INTEGER NOT NULL DEFAULT 0,
    "godownEmptyTotal" INTEGER NOT NULL DEFAULT 0,
    "vehicleFilledTotal" INTEGER NOT NULL DEFAULT 0,
    "vehicleEmptyTotal" INTEGER NOT NULL DEFAULT 0,
    "otherFilledTotal" INTEGER NOT NULL DEFAULT 0,
    "otherEmptyTotal" INTEGER NOT NULL DEFAULT 0,
    "systemFilledTotal" INTEGER NOT NULL DEFAULT 0,
    "systemEmptyTotal" INTEGER NOT NULL DEFAULT 0,
    "filledVariance" INTEGER NOT NULL DEFAULT 0,
    "emptyVariance" INTEGER NOT NULL DEFAULT 0,
    "checklist" JSONB NOT NULL DEFAULT '{}',
    "keeperNotes" TEXT,
    "proofPhotoUrl" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "submittedById" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "managerVerifiedById" TEXT,
    "managerNote" TEXT,
    "managerVerifiedAt" TIMESTAMP(3),
    "adminConfirmedById" TEXT,
    "adminNote" TEXT,
    "adminConfirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GodownDayEndReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "CashierVerificationReport" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "dailyClosingId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "dateKey" TEXT NOT NULL,
    "verifiedCashOnHand" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "verifiedExpectedCash" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "verifiedOnlineTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "verifiedUdhariTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "verifiedPendingTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "officeCashTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "officeOnlineTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "officeCreditTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "grandVerifiedTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "shortageAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "excessAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cashDenominations" JSONB DEFAULT '[]',
    "onlineBreakdown" JSONB DEFAULT '[]',
    "paymentMethodChecks" JSONB NOT NULL DEFAULT '{}',
    "employeeChecks" JSONB NOT NULL DEFAULT '[]',
    "officeChecks" JSONB NOT NULL DEFAULT '{}',
    "managerSnapshot" JSONB DEFAULT '{}',
    "hadEdits" BOOLEAN NOT NULL DEFAULT false,
    "editReason" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "submittedById" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cashierNotes" TEXT,
    "managerReviewedById" TEXT,
    "managerReviewedAt" TIMESTAMP(3),
    "managerNote" TEXT,
    "adminApprovedById" TEXT,
    "adminApprovedAt" TIMESTAMP(3),
    "adminNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CashierVerificationReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "UserPermission_agencyId_userId_idx" ON "UserPermission"("agencyId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "UserPermission_agencyId_userId_resource_action_key" ON "UserPermission"("agencyId", "userId", "resource", "action");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CylinderClosing_agencyId_dateKey_idx" ON "CylinderClosing"("agencyId", "dateKey");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CylinderClosing_agencyId_status_idx" ON "CylinderClosing"("agencyId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CylinderClosing_deliveryBoyId_idx" ON "CylinderClosing"("deliveryBoyId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CylinderClosing_tripLogId_idx" ON "CylinderClosing"("tripLogId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "CylinderClosing_agencyId_deliveryBoyId_dateKey_tripNumber_key" ON "CylinderClosing"("agencyId", "deliveryBoyId", "dateKey", "tripNumber");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CylinderClosingItem_closingId_idx" ON "CylinderClosingItem"("closingId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CylinderClosingItem_productId_idx" ON "CylinderClosingItem"("productId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "GodownDayEndReport_agencyId_status_idx" ON "GodownDayEndReport"("agencyId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "GodownDayEndReport_agencyId_date_idx" ON "GodownDayEndReport"("agencyId", "date");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "GodownDayEndReport_agencyId_dateKey_key" ON "GodownDayEndReport"("agencyId", "dateKey");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "CashierVerificationReport_dailyClosingId_key" ON "CashierVerificationReport"("dailyClosingId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CashierVerificationReport_agencyId_dateKey_idx" ON "CashierVerificationReport"("agencyId", "dateKey");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CashierVerificationReport_agencyId_status_idx" ON "CashierVerificationReport"("agencyId", "status");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "CreditLedgerEntry_deliveryRecordId_key" ON "CreditLedgerEntry"("deliveryRecordId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "DeliveryCountRequest_tripLogId_key" ON "DeliveryCountRequest"("tripLogId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DeliveryRecord_tripLogId_idx" ON "DeliveryRecord"("tripLogId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "VehicleTripLog_deliveryRequestId_idx" ON "VehicleTripLog"("deliveryRequestId");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "CreditLedgerEntry" ADD CONSTRAINT "CreditLedgerEntry_deliveryRecordId_fkey" FOREIGN KEY ("deliveryRecordId") REFERENCES "DeliveryRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "DailyClosing" ADD CONSTRAINT "DailyClosing_cashierVerifiedById_fkey" FOREIGN KEY ("cashierVerifiedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "DailyClosingEmployee" ADD CONSTRAINT "DailyClosingEmployee_cashierVerifiedById_fkey" FOREIGN KEY ("cashierVerifiedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "UserPermission" ADD CONSTRAINT "UserPermission_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "UserPermission" ADD CONSTRAINT "UserPermission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "CylinderClosing" ADD CONSTRAINT "CylinderClosing_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "CylinderClosing" ADD CONSTRAINT "CylinderClosing_deliveryBoyId_fkey" FOREIGN KEY ("deliveryBoyId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "CylinderClosing" ADD CONSTRAINT "CylinderClosing_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "DeliveryVehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "CylinderClosing" ADD CONSTRAINT "CylinderClosing_godownKeeperId_fkey" FOREIGN KEY ("godownKeeperId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "CylinderClosing" ADD CONSTRAINT "CylinderClosing_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "CylinderClosingItem" ADD CONSTRAINT "CylinderClosingItem_closingId_fkey" FOREIGN KEY ("closingId") REFERENCES "CylinderClosing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "CylinderClosingItem" ADD CONSTRAINT "CylinderClosingItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "GodownDayEndReport" ADD CONSTRAINT "GodownDayEndReport_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "GodownDayEndReport" ADD CONSTRAINT "GodownDayEndReport_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "GodownDayEndReport" ADD CONSTRAINT "GodownDayEndReport_managerVerifiedById_fkey" FOREIGN KEY ("managerVerifiedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "GodownDayEndReport" ADD CONSTRAINT "GodownDayEndReport_adminConfirmedById_fkey" FOREIGN KEY ("adminConfirmedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "CashierVerificationReport" ADD CONSTRAINT "CashierVerificationReport_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "CashierVerificationReport" ADD CONSTRAINT "CashierVerificationReport_dailyClosingId_fkey" FOREIGN KEY ("dailyClosingId") REFERENCES "DailyClosing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "CashierVerificationReport" ADD CONSTRAINT "CashierVerificationReport_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "CashierVerificationReport" ADD CONSTRAINT "CashierVerificationReport_managerReviewedById_fkey" FOREIGN KEY ("managerReviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "CashierVerificationReport" ADD CONSTRAINT "CashierVerificationReport_adminApprovedById_fkey" FOREIGN KEY ("adminApprovedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;
