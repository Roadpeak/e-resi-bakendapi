-- What each reel shows, for feature filters and jumping to a moment.
ALTER TABLE "Reel" ADD COLUMN "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Reel" ADD COLUMN "moments" JSONB;
ALTER TABLE "Reel" ADD COLUMN "aiTaggedAt" TIMESTAMP(3);
CREATE INDEX "Reel_tags_idx" ON "Reel" USING GIN ("tags");
