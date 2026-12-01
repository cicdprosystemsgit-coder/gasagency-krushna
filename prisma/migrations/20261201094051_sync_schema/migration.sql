/*
  Warnings:

  - A unique constraint covering the columns `[slug]` on the table `Agency` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[officeTransactionId]` on the table `CreditLedgerEntry` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "EmployeeExpenseStatus" AS ENUM ('PENDING', 'MANAGER_APPROVED', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "DeliveryRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'FULFILLED');

-- CreateEnum
CREATE TYPE "SecurityRequestType" AS ENUM ('CHANGE_PASSWORD', 'CHANGE_PIN');

-- CreateEnum
CREATE TYPE "SecurityRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'COMPLETED', 'EXPIRED');

-- AlterEnum
ALTER TYPE "TransactionType" ADD VALUE 'REGULATOR_REPLACE';

-- AlterTable
ALTER TABLE "CommercialSale" ADD COLUMN     "productName" TEXT;

-- AlterTable
ALTER TABLE "CompanyPayment" ADD COLUMN     "productName" TEXT;

-- AlterTable
ALTER TABLE "CreditLedgerEntry" ADD COLUMN     "officeTransactionId" TEXT;

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "areaRoute" TEXT,
ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "isDeleted" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "DailyClosing" ADD COLUMN     "cashDenominations" JSONB DEFAULT '[]',
ADD COLUMN     "cashVerified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "cashVerifiedAt" TIMESTAMP(3),
ADD COLUMN     "cashVerifiedById" TEXT,
ADD COLUMN     "excessAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "grandExpected" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "kmBasedExtra" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "shortageAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "totalCashCollected" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "totalOnlinePayment" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "totalUdhari" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "DeliveryRecord" ADD COLUMN     "additionalImageUrl" TEXT,
ADD COLUMN     "customerCardUrl" TEXT,
ADD COLUMN     "paymentReceiptUrl" TEXT,
ADD COLUMN     "photosCapturedAt" TIMESTAMP(3),
ADD COLUMN     "productName" TEXT;

-- AlterTable
ALTER TABLE "GodownInventory" ADD COLUMN     "productName" TEXT;

-- AlterTable
ALTER TABLE "GodownRecord" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "isDeleted" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "OfficeTransaction" ADD COLUMN     "customerId" TEXT,
ADD COLUMN     "productName" TEXT;

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "isDeleted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "maxStock" INTEGER DEFAULT 0,
ADD COLUMN     "minStock" INTEGER DEFAULT 0,
ADD COLUMN     "sortOrder" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "StockRecord" ADD COLUMN     "productName" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "avatarUrl" TEXT,
ADD COLUMN     "loginPin" TEXT;

-- AlterTable
ALTER TABLE "VehicleTripLog" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "isDeleted" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "ProductUpdateHistory" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "changedBy" TEXT NOT NULL,
    "changedByName" TEXT,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changes" JSONB NOT NULL,
    "snapshotUnitCost" DOUBLE PRECISION NOT NULL,
    "snapshotSaleRate" DOUBLE PRECISION NOT NULL,
    "snapshotMargin" DOUBLE PRECISION NOT NULL,
    "snapshotGstRate" DOUBLE PRECISION NOT NULL,
    "snapshotHsnCode" TEXT,
    "snapshotName" TEXT NOT NULL,
    "changeNote" TEXT,

    CONSTRAINT "ProductUpdateHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DailyStockRegister" (
    "id" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "agencyId" TEXT NOT NULL,
    "cashNotes" JSONB,
    "physicalStock" JSONB,
    "stockLimits" JSONB,
    "godownExpenses" JSONB,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "submittedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DailyStockRegister_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RegulatorRecord" (
    "id" TEXT NOT NULL,
    "regulatorNo" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ISSUED',
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "customerId" TEXT NOT NULL,
    "officeTransactionId" TEXT,
    "replacedById" TEXT,
    "replacesId" TEXT,
    "notes" TEXT,
    "agencyId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RegulatorRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DailyClosingEmployee" (
    "id" TEXT NOT NULL,
    "dailyClosingId" TEXT NOT NULL,
    "deliveryBoyId" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "cylinderBreakdown" JSONB NOT NULL DEFAULT '[]',
    "totalDelivered" INTEGER NOT NULL DEFAULT 0,
    "pendingQty" INTEGER NOT NULL DEFAULT 0,
    "returnedQty" INTEGER NOT NULL DEFAULT 0,
    "udhariAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cashCollected" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "onlineAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "kmBasedExtra" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "expectedTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "actualCashGiven" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cashDenominations" JSONB DEFAULT '[]',
    "shortageAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "excessAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "notes" TEXT,
    "fetchedFromDeliveries" BOOLEAN NOT NULL DEFAULT true,
    "isOfficeSale" BOOLEAN NOT NULL DEFAULT false,
    "editedByManagerId" TEXT,
    "editedAt" TIMESTAMP(3),
    "submissionStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "submittedAt" TIMESTAMP(3),
    "managerVerifiedAt" TIMESTAMP(3),
    "adminConfirmedAt" TIMESTAMP(3),
    "shortageAddedToUdhari" BOOLEAN NOT NULL DEFAULT false,
    "salaryAdvanceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DailyClosingEmployee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserFcmToken" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserFcmToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryPhotoBackup" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "triggeredById" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "totalPhotos" INTEGER NOT NULL DEFAULT 0,
    "copiedPhotos" INTEGER NOT NULL DEFAULT 0,
    "failedPhotos" INTEGER NOT NULL DEFAULT 0,
    "skippedPhotos" INTEGER NOT NULL DEFAULT 0,
    "fromDate" TIMESTAMP(3) NOT NULL,
    "toDate" TIMESTAMP(3) NOT NULL,
    "s3Bucket" TEXT,
    "s3Prefix" TEXT,
    "driveEnabled" BOOLEAN NOT NULL DEFAULT false,
    "driveCopiedPhotos" INTEGER NOT NULL DEFAULT 0,
    "driveSkippedPhotos" INTEGER NOT NULL DEFAULT 0,
    "driveFailedPhotos" INTEGER NOT NULL DEFAULT 0,
    "driveRootFolderId" TEXT,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "DeliveryPhotoBackup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeeExpense" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "submittedById" TEXT NOT NULL,
    "expenseDate" TIMESTAMP(3) NOT NULL,
    "categoryId" TEXT,
    "categoryLabel" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "receiptUrl" TEXT,
    "receiptPublicId" TEXT,
    "note" TEXT,
    "status" "EmployeeExpenseStatus" NOT NULL DEFAULT 'PENDING',
    "managerId" TEXT,
    "managerNote" TEXT,
    "managerReviewedAt" TIMESTAMP(3),
    "adminId" TEXT,
    "adminNote" TEXT,
    "adminReviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployeeExpense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryCountRequest" (
    "id" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "requestedById" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "totalRequested" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "status" "DeliveryRequestStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedById" TEXT,
    "reviewNote" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "fulfilledById" TEXT,
    "fulfilledItems" JSONB,
    "totalLoaded" INTEGER,
    "fuelLitres" DOUBLE PRECISION,
    "fuelAmount" DOUBLE PRECISION,
    "fuelType" TEXT,
    "fulfilledAt" TIMESTAMP(3),
    "godownNotes" TEXT,
    "agencyId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeliveryCountRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SecurityChangeRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "agencyId" TEXT,
    "type" "SecurityRequestType" NOT NULL,
    "status" "SecurityRequestStatus" NOT NULL DEFAULT 'PENDING',
    "userNote" TEXT,
    "adminResponseNote" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "approvalToken" TEXT,
    "expiresAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SecurityChangeRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProductUpdateHistory_productId_changedAt_idx" ON "ProductUpdateHistory"("productId", "changedAt");

-- CreateIndex
CREATE INDEX "ProductUpdateHistory_agencyId_changedAt_idx" ON "ProductUpdateHistory"("agencyId", "changedAt");

-- CreateIndex
CREATE INDEX "DailyStockRegister_agencyId_date_idx" ON "DailyStockRegister"("agencyId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "DailyStockRegister_agencyId_date_key" ON "DailyStockRegister"("agencyId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "RegulatorRecord_officeTransactionId_key" ON "RegulatorRecord"("officeTransactionId");

-- CreateIndex
CREATE UNIQUE INDEX "RegulatorRecord_replacedById_key" ON "RegulatorRecord"("replacedById");

-- CreateIndex
CREATE INDEX "RegulatorRecord_regulatorNo_agencyId_idx" ON "RegulatorRecord"("regulatorNo", "agencyId");

-- CreateIndex
CREATE UNIQUE INDEX "UserFcmToken_token_key" ON "UserFcmToken"("token");

-- CreateIndex
CREATE INDEX "UserFcmToken_userId_idx" ON "UserFcmToken"("userId");

-- CreateIndex
CREATE INDEX "UserFcmToken_agencyId_idx" ON "UserFcmToken"("agencyId");

-- CreateIndex
CREATE INDEX "DeliveryPhotoBackup_agencyId_startedAt_idx" ON "DeliveryPhotoBackup"("agencyId", "startedAt");

-- CreateIndex
CREATE INDEX "EmployeeExpense_agencyId_status_idx" ON "EmployeeExpense"("agencyId", "status");

-- CreateIndex
CREATE INDEX "EmployeeExpense_submittedById_idx" ON "EmployeeExpense"("submittedById");

-- CreateIndex
CREATE INDEX "DeliveryCountRequest_agencyId_status_idx" ON "DeliveryCountRequest"("agencyId", "status");

-- CreateIndex
CREATE INDEX "DeliveryCountRequest_agencyId_date_idx" ON "DeliveryCountRequest"("agencyId", "date");

-- CreateIndex
CREATE INDEX "DeliveryCountRequest_requestedById_idx" ON "DeliveryCountRequest"("requestedById");

-- CreateIndex
CREATE UNIQUE INDEX "SecurityChangeRequest_approvalToken_key" ON "SecurityChangeRequest"("approvalToken");

-- CreateIndex
CREATE INDEX "SecurityChangeRequest_userId_status_idx" ON "SecurityChangeRequest"("userId", "status");

-- CreateIndex
CREATE INDEX "SecurityChangeRequest_agencyId_status_idx" ON "SecurityChangeRequest"("agencyId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Agency_slug_key" ON "Agency"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "CreditLedgerEntry_officeTransactionId_key" ON "CreditLedgerEntry"("officeTransactionId");

-- CreateIndex
CREATE INDEX "Customer_agencyId_idx" ON "Customer"("agencyId");

-- CreateIndex
CREATE INDEX "Customer_agencyId_type_idx" ON "Customer"("agencyId", "type");

-- CreateIndex
CREATE INDEX "Customer_agencyId_customerCode_idx" ON "Customer"("agencyId", "customerCode");

-- CreateIndex
CREATE INDEX "Customer_agencyId_phone_idx" ON "Customer"("agencyId", "phone");

-- CreateIndex
CREATE INDEX "Customer_agencyId_name_idx" ON "Customer"("agencyId", "name");

-- CreateIndex
CREATE INDEX "Customer_agencyId_areaRoute_idx" ON "Customer"("agencyId", "areaRoute");

-- CreateIndex
CREATE INDEX "Customer_agencyId_isDeleted_idx" ON "Customer"("agencyId", "isDeleted");

-- AddForeignKey
ALTER TABLE "ProductUpdateHistory" ADD CONSTRAINT "ProductUpdateHistory_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductUpdateHistory" ADD CONSTRAINT "ProductUpdateHistory_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyStockRegister" ADD CONSTRAINT "DailyStockRegister_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfficeTransaction" ADD CONSTRAINT "OfficeTransaction_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditLedgerEntry" ADD CONSTRAINT "CreditLedgerEntry_officeTransactionId_fkey" FOREIGN KEY ("officeTransactionId") REFERENCES "OfficeTransaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RegulatorRecord" ADD CONSTRAINT "RegulatorRecord_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RegulatorRecord" ADD CONSTRAINT "RegulatorRecord_officeTransactionId_fkey" FOREIGN KEY ("officeTransactionId") REFERENCES "OfficeTransaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RegulatorRecord" ADD CONSTRAINT "RegulatorRecord_replacedById_fkey" FOREIGN KEY ("replacedById") REFERENCES "RegulatorRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RegulatorRecord" ADD CONSTRAINT "RegulatorRecord_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyClosingEmployee" ADD CONSTRAINT "DailyClosingEmployee_dailyClosingId_fkey" FOREIGN KEY ("dailyClosingId") REFERENCES "DailyClosing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyClosingEmployee" ADD CONSTRAINT "DailyClosingEmployee_deliveryBoyId_fkey" FOREIGN KEY ("deliveryBoyId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyClosingEmployee" ADD CONSTRAINT "DailyClosingEmployee_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserFcmToken" ADD CONSTRAINT "UserFcmToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryPhotoBackup" ADD CONSTRAINT "DeliveryPhotoBackup_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryPhotoBackup" ADD CONSTRAINT "DeliveryPhotoBackup_triggeredById_fkey" FOREIGN KEY ("triggeredById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeExpense" ADD CONSTRAINT "EmployeeExpense_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeExpense" ADD CONSTRAINT "EmployeeExpense_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeExpense" ADD CONSTRAINT "EmployeeExpense_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ExpenseCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeExpense" ADD CONSTRAINT "EmployeeExpense_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeExpense" ADD CONSTRAINT "EmployeeExpense_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryCountRequest" ADD CONSTRAINT "DeliveryCountRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryCountRequest" ADD CONSTRAINT "DeliveryCountRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryCountRequest" ADD CONSTRAINT "DeliveryCountRequest_fulfilledById_fkey" FOREIGN KEY ("fulfilledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryCountRequest" ADD CONSTRAINT "DeliveryCountRequest_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SecurityChangeRequest" ADD CONSTRAINT "SecurityChangeRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SecurityChangeRequest" ADD CONSTRAINT "SecurityChangeRequest_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SecurityChangeRequest" ADD CONSTRAINT "SecurityChangeRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
