ALTER TABLE "PurchaseMaterial" ADD COLUMN "category" TEXT NOT NULL DEFAULT 'Diğer';
ALTER TABLE "PurchaseMaterial" ADD COLUMN "code" TEXT NOT NULL DEFAULT '';
ALTER TABLE "PurchaseMaterial" ADD COLUMN "priceEnteredByName" TEXT;

UPDATE "PurchaseMaterial" SET "code" = 'MZL-' || "id" WHERE "code" = '';

CREATE INDEX "PurchaseMaterial_tenantId_category_idx" ON "PurchaseMaterial"("tenantId", "category");
CREATE UNIQUE INDEX "PurchaseMaterial_code_key" ON "PurchaseMaterial"("code");

