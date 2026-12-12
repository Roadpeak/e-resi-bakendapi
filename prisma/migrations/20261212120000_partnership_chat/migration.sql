-- One chat per developer–agent partnership, opened from the partnership page.
ALTER TABLE "Conversation" ADD COLUMN "partnershipId" TEXT;
CREATE UNIQUE INDEX "Conversation_partnershipId_key" ON "Conversation"("partnershipId");
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_partnershipId_fkey" FOREIGN KEY ("partnershipId") REFERENCES "AgentPartnership"("id") ON DELETE SET NULL ON UPDATE CASCADE;
