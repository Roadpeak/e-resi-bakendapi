ALTER TABLE "Reel" ADD COLUMN IF NOT EXISTS "title" TEXT;
ALTER TABLE "Reel" ADD COLUMN IF NOT EXISTS "hashtags" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Reel" ADD COLUMN IF NOT EXISTS "aiSummary" TEXT;

CREATE TABLE IF NOT EXISTS "InterestSignal" (
  "id" TEXT NOT NULL,
  "userId" TEXT,
  "visitorId" TEXT,
  "source" TEXT NOT NULL DEFAULT 'reel-ask',
  "reelId" TEXT,
  "propertyId" TEXT,
  "rentListingId" TEXT,
  "ownerId" TEXT,
  "city" TEXT,
  "neighborhood" TEXT,
  "category" "PropertyCategory",
  "deal" TEXT,
  "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "question" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InterestSignal_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "InterestSignal_userId_createdAt_idx" ON "InterestSignal"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "InterestSignal_visitorId_createdAt_idx" ON "InterestSignal"("visitorId", "createdAt");
DO $$ BEGIN
  ALTER TABLE "InterestSignal" ADD CONSTRAINT "InterestSignal_reelId_fkey" FOREIGN KEY ("reelId") REFERENCES "Reel"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
