ALTER TABLE "SalesOrder" ADD COLUMN "workflowStage" TEXT NOT NULL DEFAULT 'TEKNIK_OFIS';
ALTER TABLE "SalesOrder" ADD COLUMN "customerAdvanceAmount" REAL NOT NULL DEFAULT 0;
ALTER TABLE "SalesOrder" ADD COLUMN "requiredAdvanceAmount" REAL NOT NULL DEFAULT 0;
ALTER TABLE "SalesOrder" ADD COLUMN "freightResponsibility" TEXT NOT NULL DEFAULT 'CUSTOMER';
ALTER TABLE "SalesOrderItem" ADD COLUMN "productType" TEXT;
ALTER TABLE "SalesOrderItem" ADD COLUMN "productSubtype" TEXT;
ALTER TABLE "SalesOrderItem" ADD COLUMN "dimensions" TEXT;
ALTER TABLE "SalesOrderItem" ADD COLUMN "costPrice" REAL;

CREATE TABLE "OrderWorkflowEvent" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "fromStage" TEXT,
  "toStage" TEXT NOT NULL,
  "note" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OrderWorkflowEvent_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "OrderWorkflowEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "SalesOrder" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "OrderWorkflowEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "OrderWorkflowEvent_tenantId_orderId_createdAt_idx" ON "OrderWorkflowEvent"("tenantId", "orderId", "createdAt");
CREATE INDEX "OrderWorkflowEvent_tenantId_toStage_createdAt_idx" ON "OrderWorkflowEvent"("tenantId", "toStage", "createdAt");

CREATE TABLE "OrderPayment" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'ADVANCE',
  "amount" REAL NOT NULL,
  "method" TEXT NOT NULL,
  "paidAt" DATETIME NOT NULL,
  "note" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OrderPayment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "OrderPayment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "SalesOrder" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "OrderPayment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "OrderPayment_tenantId_orderId_paidAt_idx" ON "OrderPayment"("tenantId", "orderId", "paidAt");

CREATE TABLE "ProductionTask" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "jobId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "department" TEXT NOT NULL DEFAULT 'PRODUCTION',
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "optional" BOOLEAN NOT NULL DEFAULT false,
  "status" TEXT NOT NULL DEFAULT 'BEKLIYOR',
  "assignedToId" TEXT,
  "startedAt" DATETIME,
  "completedAt" DATETIME,
  "note" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "ProductionTask_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ProductionTask_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "ProductionJob" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ProductionTask_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "ProductionTask_tenantId_department_status_sortOrder_idx" ON "ProductionTask"("tenantId", "department", "status", "sortOrder");
CREATE INDEX "ProductionTask_tenantId_jobId_sortOrder_idx" ON "ProductionTask"("tenantId", "jobId", "sortOrder");
CREATE INDEX "ProductionTask_tenantId_assignedToId_status_idx" ON "ProductionTask"("tenantId", "assignedToId", "status");

UPDATE "SalesOrder" SET "workflowStage" = 'ESKI_KAYIT' WHERE "createdAt" < CURRENT_TIMESTAMP;

UPDATE "Tenant" SET "enabledModules" = json_insert("enabledModules", '$[#]', 'technical-office') WHERE json_valid("enabledModules") AND NOT EXISTS (SELECT 1 FROM json_each("enabledModules") WHERE value = 'technical-office');
UPDATE "Tenant" SET "enabledModules" = json_insert("enabledModules", '$[#]', 'costing') WHERE json_valid("enabledModules") AND NOT EXISTS (SELECT 1 FROM json_each("enabledModules") WHERE value = 'costing');
UPDATE "Tenant" SET "enabledModules" = json_insert("enabledModules", '$[#]', 'accounting') WHERE json_valid("enabledModules") AND NOT EXISTS (SELECT 1 FROM json_each("enabledModules") WHERE value = 'accounting');
UPDATE "Tenant" SET "enabledModules" = json_insert("enabledModules", '$[#]', 'quality') WHERE json_valid("enabledModules") AND NOT EXISTS (SELECT 1 FROM json_each("enabledModules") WHERE value = 'quality');
UPDATE "Tenant" SET "enabledModules" = json_insert("enabledModules", '$[#]', 'assembly') WHERE json_valid("enabledModules") AND NOT EXISTS (SELECT 1 FROM json_each("enabledModules") WHERE value = 'assembly');
UPDATE "Tenant" SET "enabledModules" = json_insert("enabledModules", '$[#]', 'shipping') WHERE json_valid("enabledModules") AND NOT EXISTS (SELECT 1 FROM json_each("enabledModules") WHERE value = 'shipping');
