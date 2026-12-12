-- The verified badge, removable by an admin without delisting the agent.
ALTER TABLE "AgentProfile" ADD COLUMN "badgeRemovedAt" TIMESTAMP(3);
ALTER TABLE "AgentProfile" ADD COLUMN "badgeRemovedBy" TEXT;
ALTER TABLE "AgentProfile" ADD COLUMN "badgeRemovedReason" TEXT;
ALTER TABLE "AgentProfile" ADD COLUMN "badgeRequirements" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "AgentProfile" ADD COLUMN "badgeSubmission" JSONB;
ALTER TABLE "AgentProfile" ADD COLUMN "badgeSubmittedAt" TIMESTAMP(3);
