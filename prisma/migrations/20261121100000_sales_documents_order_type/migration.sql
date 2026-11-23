-- Add order classification while assigning existing orders the standard factory type.
ALTER TABLE "SalesOrder" ADD COLUMN "orderType" TEXT NOT NULL DEFAULT 'F';

CREATE TABLE "SalesDocument" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "offerId" TEXT,
    "orderId" TEXT,
    "documentType" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SalesDocument_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SalesDocument_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "SalesDocument_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "SalesDocument_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "Offer" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SalesDocument_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "SalesOrder" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "SalesDocument_storageKey_key" ON "SalesDocument"("storageKey");
CREATE INDEX "SalesDocument_tenantId_offerId_createdAt_idx" ON "SalesDocument"("tenantId", "offerId", "createdAt");
CREATE INDEX "SalesDocument_tenantId_orderId_createdAt_idx" ON "SalesDocument"("tenantId", "orderId", "createdAt");
CREATE INDEX "SalesDocument_tenantId_customerId_createdAt_idx" ON "SalesDocument"("tenantId", "customerId", "createdAt");
