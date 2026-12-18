ALTER TYPE "InvoiceKind" ADD VALUE IF NOT EXISTS 'AUDIO_GUIDE';
ALTER TABLE "User" ADD COLUMN "audioGuideFree" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "AudioGuide" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "unlockedAt" TIMESTAMP(3),
    "unlockedBy" TEXT,
    "invoiceId" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'NONE',
    "error" TEXT,
    "script" JSONB,
    "sourceHash" TEXT,
    "voice" TEXT,
    "builtAt" TIMESTAMP(3),
    "plays" INTEGER NOT NULL DEFAULT 0,
    "finishes" INTEGER NOT NULL DEFAULT 0,
    "actions" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AudioGuide_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AudioGuide_propertyId_key" ON "AudioGuide"("propertyId");
CREATE INDEX "AudioGuide_unlockedAt_idx" ON "AudioGuide"("unlockedAt");
ALTER TABLE "AudioGuide" ADD CONSTRAINT "AudioGuide_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;
