-- Phone app downloads, installs and daily opens.
CREATE TABLE "AppEvent" (
  "id" TEXT NOT NULL,
  "platform" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "installId" TEXT,
  "version" TEXT,
  "build" INTEGER,
  "day" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AppEvent_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AppEvent_installId_kind_day_key" ON "AppEvent"("installId", "kind", "day");
CREATE INDEX "AppEvent_kind_createdAt_idx" ON "AppEvent"("kind", "createdAt");
CREATE INDEX "AppEvent_platform_kind_idx" ON "AppEvent"("platform", "kind");
