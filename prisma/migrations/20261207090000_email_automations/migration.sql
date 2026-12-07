-- Last seen, filled from the last login so nobody looks away on day one.
ALTER TABLE "User" ADD COLUMN "lastSeenAt" TIMESTAMP(3);
UPDATE "User" SET "lastSeenAt" = COALESCE("lastLoginAt", "createdAt");
CREATE INDEX "User_lastSeenAt_idx" ON "User"("lastSeenAt");

CREATE TABLE "EmailAutomation" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "subject" TEXT NOT NULL,
    "preheader" TEXT,
    "heading" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "ctaLabel" TEXT,
    "ctaUrl" TEXT,
    "cooldownDays" INTEGER NOT NULL,
    "maxPerPerson" INTEGER,
    "sent" INTEGER NOT NULL DEFAULT 0,
    "opened" INTEGER NOT NULL DEFAULT 0,
    "clicked" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "EmailAutomation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "EmailAutomation_key_key" ON "EmailAutomation"("key");

CREATE TABLE "AutomationSend" (
    "id" TEXT NOT NULL,
    "automationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "subject" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "facts" JSONB,
    "links" TEXT[],
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "openedAt" TIMESTAMP(3),
    "clickedAt" TIMESTAMP(3),
    CONSTRAINT "AutomationSend_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AutomationSend_userId_sentAt_idx" ON "AutomationSend"("userId", "sentAt");
CREATE INDEX "AutomationSend_automationId_sentAt_idx" ON "AutomationSend"("automationId", "sentAt");
CREATE INDEX "AutomationSend_sentAt_idx" ON "AutomationSend"("sentAt");
ALTER TABLE "AutomationSend" ADD CONSTRAINT "AutomationSend_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "EmailAutomation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
