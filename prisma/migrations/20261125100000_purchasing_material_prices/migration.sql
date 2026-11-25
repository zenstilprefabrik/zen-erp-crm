CREATE TABLE "PurchaseMaterial" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "unit" TEXT NOT NULL,
  "unitPrice" REAL NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "PurchaseMaterial_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "PurchaseMaterial_tenantId_updatedAt_idx" ON "PurchaseMaterial"("tenantId", "updatedAt");
CREATE INDEX "PurchaseMaterial_tenantId_description_idx" ON "PurchaseMaterial"("tenantId", "description");

UPDATE "Tenant"
SET "enabledModules" = substr("enabledModules", 1, length("enabledModules") - 1) || ',"purchasing"]'
WHERE "enabledModules" LIKE '[%]' AND "enabledModules" NOT LIKE '%"purchasing"%';
