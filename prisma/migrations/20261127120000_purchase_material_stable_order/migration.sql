ALTER TABLE "PurchaseMaterial" ADD COLUMN "displayOrder" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Tenant" ADD COLUMN "purchaseMaterialSequence" INTEGER NOT NULL DEFAULT 0;

WITH ranked AS (
    SELECT "id", ROW_NUMBER() OVER (PARTITION BY "tenantId" ORDER BY "updatedAt" DESC, "description" ASC, "id" ASC) AS "rowNumber"
    FROM "PurchaseMaterial"
)
UPDATE "PurchaseMaterial"
SET "displayOrder" = (SELECT "rowNumber" FROM ranked WHERE ranked."id" = "PurchaseMaterial"."id");

UPDATE "Tenant"
SET "purchaseMaterialSequence" = COALESCE((SELECT MAX("displayOrder") FROM "PurchaseMaterial" WHERE "PurchaseMaterial"."tenantId" = "Tenant"."id"), 0);

CREATE UNIQUE INDEX "PurchaseMaterial_tenantId_displayOrder_key" ON "PurchaseMaterial"("tenantId", "displayOrder");
