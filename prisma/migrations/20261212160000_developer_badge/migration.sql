-- The verified badge for developers, removable without hiding them.
ALTER TABLE "DeveloperProfile" ADD COLUMN "badgeRemovedAt" TIMESTAMP(3);
ALTER TABLE "DeveloperProfile" ADD COLUMN "badgeRemovedBy" TEXT;
ALTER TABLE "DeveloperProfile" ADD COLUMN "badgeRemovedReason" TEXT;
ALTER TABLE "DeveloperProfile" ADD COLUMN "badgeRequirements" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "DeveloperProfile" ADD COLUMN "badgeSubmission" JSONB;
ALTER TABLE "DeveloperProfile" ADD COLUMN "badgeSubmittedAt" TIMESTAMP(3);
