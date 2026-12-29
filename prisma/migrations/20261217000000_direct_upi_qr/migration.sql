-- Direct UPI QR payment collection (no payment gateway, 0% fee)
ALTER TABLE "Agency"
  ADD COLUMN "upiId"           TEXT,
  ADD COLUMN "upiMerchantName" TEXT,
  ADD COLUMN "upiQrEnabled"    BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "DeliveryRecord"
  ADD COLUMN "utrNo" TEXT;

CREATE INDEX "DeliveryRecord_agencyId_utrNo_idx" ON "DeliveryRecord"("agencyId", "utrNo");

CREATE TABLE "UpiPaymentRequest" (
  "id"               TEXT NOT NULL,
  "agencyId"         TEXT NOT NULL,
  "deliveryBoyId"    TEXT NOT NULL,
  "customerId"       TEXT,
  "deliveryRecordId" TEXT,
  "amount"           DOUBLE PRECISION NOT NULL,
  "upiId"            TEXT NOT NULL,
  "merchantName"     TEXT NOT NULL,
  "txnRef"           TEXT NOT NULL,
  "paymentApp"       TEXT NOT NULL DEFAULT 'UPI',
  "status"           TEXT NOT NULL DEFAULT 'PENDING',
  "utrNo"            TEXT,
  "note"             TEXT,
  "confirmedAt"      TIMESTAMP(3),
  "cancelledAt"      TIMESTAMP(3),
  "createdAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"        TIMESTAMP(3) NOT NULL,

  CONSTRAINT "UpiPaymentRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "UpiPaymentRequest_deliveryRecordId_key" ON "UpiPaymentRequest"("deliveryRecordId");
CREATE UNIQUE INDEX "UpiPaymentRequest_txnRef_key" ON "UpiPaymentRequest"("txnRef");
CREATE INDEX "UpiPaymentRequest_agencyId_createdAt_idx" ON "UpiPaymentRequest"("agencyId", "createdAt");
CREATE INDEX "UpiPaymentRequest_agencyId_deliveryBoyId_createdAt_idx" ON "UpiPaymentRequest"("agencyId", "deliveryBoyId", "createdAt");
CREATE INDEX "UpiPaymentRequest_agencyId_status_createdAt_idx" ON "UpiPaymentRequest"("agencyId", "status", "createdAt");
CREATE INDEX "UpiPaymentRequest_agencyId_utrNo_idx" ON "UpiPaymentRequest"("agencyId", "utrNo");

ALTER TABLE "UpiPaymentRequest"
  ADD CONSTRAINT "UpiPaymentRequest_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "UpiPaymentRequest_deliveryBoyId_fkey" FOREIGN KEY ("deliveryBoyId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "UpiPaymentRequest_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "UpiPaymentRequest_deliveryRecordId_fkey" FOREIGN KEY ("deliveryRecordId") REFERENCES "DeliveryRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

