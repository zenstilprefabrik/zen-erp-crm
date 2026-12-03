ALTER TABLE "SalesOrder" ADD COLUMN "workflowReturnStage" TEXT;

CREATE TABLE "TenantEmailSettings" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "host" TEXT NOT NULL,
  "port" INTEGER NOT NULL,
  "security" TEXT NOT NULL DEFAULT 'STARTTLS',
  "username" TEXT NOT NULL,
  "password" TEXT NOT NULL,
  "fromName" TEXT NOT NULL,
  "fromAddress" TEXT NOT NULL,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "TenantEmailSettings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "TenantEmailSettings_tenantId_key" ON "TenantEmailSettings"("tenantId");
