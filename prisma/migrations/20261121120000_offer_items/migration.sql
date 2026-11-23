CREATE TABLE "OfferItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "offerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "quantity" REAL NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'Adet',
    "unitPrice" REAL NOT NULL,
    "total" REAL NOT NULL,
    CONSTRAINT "OfferItem_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "Offer" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "OfferItem_offerId_idx" ON "OfferItem"("offerId");

INSERT INTO "OfferItem" ("id", "offerId", "name", "quantity", "unit", "unitPrice", "total")
SELECT lower(hex(randomblob(16))), "id", "subject", 1, 'Adet', "amount", "amount"
FROM "Offer";
