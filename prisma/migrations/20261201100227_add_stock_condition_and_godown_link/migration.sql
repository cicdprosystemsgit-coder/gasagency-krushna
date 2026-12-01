-- CreateEnum
CREATE TYPE "StockCondition" AS ENUM ('FILLED', 'EMPTY');

-- AlterTable
ALTER TABLE "GodownInventory" ADD COLUMN     "godownRecordId" TEXT,
ADD COLUMN     "stockType" "StockCondition" NOT NULL DEFAULT 'FILLED';

-- CreateIndex
CREATE INDEX "GodownInventory_agencyId_productId_stockType_idx" ON "GodownInventory"("agencyId", "productId", "stockType");

-- CreateIndex
CREATE INDEX "GodownInventory_godownRecordId_idx" ON "GodownInventory"("godownRecordId");

-- Backfill existing empty starting stock and plant vehicle empty returns
UPDATE "GodownInventory"
SET "stockType" = 'EMPTY'
WHERE "batchNo" = 'EMPTY_STARTING'
   OR ("moveType" = 'DISPATCHED' AND ("notes" ILIKE '%Co. Vehicle Exit%' OR "notes" ILIKE '%Vehicle Exit%'));
