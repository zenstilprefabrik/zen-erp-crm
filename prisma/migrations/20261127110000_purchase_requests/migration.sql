CREATE TABLE "PurchaseRequest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "materialName" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'Diğer',
    "quantity" REAL NOT NULL,
    "unit" TEXT NOT NULL,
    "neededBy" DATETIME,
    "details" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "supplierName" TEXT,
    "orderDate" DATETIME,
    "expectedDeliveryAt" DATETIME,
    "receivedAt" DATETIME,
    "purchasingNote" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PurchaseRequest_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PurchaseRequest_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "PurchaseRequest_tenantId_status_createdAt_idx" ON "PurchaseRequest"("tenantId", "status", "createdAt");
CREATE INDEX "PurchaseRequest_tenantId_requesterId_createdAt_idx" ON "PurchaseRequest"("tenantId", "requesterId", "createdAt");
CREATE INDEX "PurchaseRequest_tenantId_expectedDeliveryAt_idx" ON "PurchaseRequest"("tenantId", "expectedDeliveryAt");

UPDATE "Tenant"
SET "enabledModules" = json_insert(CASE WHEN json_valid("enabledModules") THEN "enabledModules" ELSE '[]' END, '$[#]', 'purchase-requests')
WHERE NOT EXISTS (
    SELECT 1 FROM json_each(CASE WHEN json_valid("enabledModules") THEN "enabledModules" ELSE '[]' END)
    WHERE value = 'purchase-requests'
);

UPDATE "User"
SET "enabledModules" = json_insert(CASE WHEN json_valid("enabledModules") THEN "enabledModules" ELSE '[]' END, '$[#]', 'purchase-requests')
WHERE "enabledModules" IS NOT NULL
AND NOT EXISTS (
    SELECT 1 FROM json_each(CASE WHEN json_valid("enabledModules") THEN "enabledModules" ELSE '[]' END)
    WHERE value = 'purchase-requests'
);
