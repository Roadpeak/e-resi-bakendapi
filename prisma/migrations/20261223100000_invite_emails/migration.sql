ALTER TABLE "PartnerInvite" ADD COLUMN IF NOT EXISTS "autoEmails" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "PartnerInvite" ADD COLUMN IF NOT EXISTS "stoppedAt" TIMESTAMP(3);
ALTER TABLE "PartnerInvite" ADD COLUMN IF NOT EXISTS "source" TEXT;
CREATE INDEX IF NOT EXISTS "PartnerInvite_email_idx" ON "PartnerInvite"("email");

CREATE TABLE IF NOT EXISTS "PartnerInviteEmail" (
    "id" TEXT NOT NULL,
    "inviteId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "sentTo" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "html" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PartnerInviteEmail_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PartnerInviteEmail_inviteId_kind_createdAt_idx" ON "PartnerInviteEmail"("inviteId", "kind", "createdAt");
CREATE INDEX IF NOT EXISTS "PartnerInviteEmail_createdAt_idx" ON "PartnerInviteEmail"("createdAt");
DO $$ BEGIN
  ALTER TABLE "PartnerInviteEmail" ADD CONSTRAINT "PartnerInviteEmail_inviteId_fkey" FOREIGN KEY ("inviteId") REFERENCES "PartnerInvite"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
