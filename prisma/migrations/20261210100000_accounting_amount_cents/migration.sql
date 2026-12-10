ALTER TABLE "AccountingRecord" ADD COLUMN "amountCents" INTEGER NOT NULL DEFAULT 0;

UPDATE "AccountingRecord"
SET "amountCents" = CAST(ROUND("amount" * 100) AS INTEGER);
