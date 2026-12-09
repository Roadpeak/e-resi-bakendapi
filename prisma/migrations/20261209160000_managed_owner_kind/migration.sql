-- Agencies, agents and landlords, not only developers, own listings e-resi runs.
CREATE TYPE "ManagedOwnerKind" AS ENUM ('DEVELOPER', 'AGENCY', 'AGENT', 'LANDLORD');
ALTER TABLE "ManagedListing" ADD COLUMN "ownerKind" "ManagedOwnerKind" NOT NULL DEFAULT 'DEVELOPER';
ALTER TABLE "ManagedListing" ADD COLUMN "transferredToAgentId" TEXT;
ALTER TABLE "ManagedListing" ADD CONSTRAINT "ManagedListing_transferredToAgentId_fkey" FOREIGN KEY ("transferredToAgentId") REFERENCES "AgentProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
