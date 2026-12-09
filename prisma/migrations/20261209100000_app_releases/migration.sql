CREATE TABLE "AppRelease" (
    "id" TEXT NOT NULL,
    "platform" TEXT NOT NULL DEFAULT 'ANDROID',
    "version" TEXT NOT NULL,
    "build" INTEGER NOT NULL,
    "url" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AppRelease_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AppRelease_platform_build_key" ON "AppRelease"("platform", "build");
