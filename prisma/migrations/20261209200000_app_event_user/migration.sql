-- Which signed-in account a phone's daily open belongs to.
ALTER TABLE "AppEvent" ADD COLUMN "userId" TEXT;
CREATE INDEX "AppEvent_userId_createdAt_idx" ON "AppEvent"("userId", "createdAt");
