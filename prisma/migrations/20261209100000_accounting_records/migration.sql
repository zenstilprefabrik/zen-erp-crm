CREATE TABLE "AccountingRecord" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "recordType" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "counterpartyType" TEXT,
  "counterpartyName" TEXT,
  "direction" TEXT NOT NULL,
  "category" TEXT,
  "amount" REAL NOT NULL,
  "recordDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "dueDate" DATETIME,
  "method" TEXT,
  "reference" TEXT,
  "notes" TEXT,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "reconciledAt" DATETIME,
  "createdById" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "AccountingRecord_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "AccountingRecord_tenantId_recordType_recordDate_idx" ON "AccountingRecord"("tenantId", "recordType", "recordDate");
CREATE INDEX "AccountingRecord_tenantId_recordType_dueDate_status_idx" ON "AccountingRecord"("tenantId", "recordType", "dueDate", "status");
CREATE INDEX "AccountingRecord_tenantId_counterpartyType_counterpartyName_idx" ON "AccountingRecord"("tenantId", "counterpartyType", "counterpartyName");
