-- DB-level partial unique UTR indexes to prevent concurrent duplicate UTR race conditions
CREATE UNIQUE INDEX IF NOT EXISTS "DeliveryRecord_agencyId_utrNo_unique_idx"
  ON "DeliveryRecord" ("agencyId", "utrNo")
  WHERE "utrNo" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "UpiPaymentRequest_agencyId_utrNo_active_unique_idx"
  ON "UpiPaymentRequest" ("agencyId", "utrNo")
  WHERE "utrNo" IS NOT NULL AND "status" <> 'CANCELLED';

