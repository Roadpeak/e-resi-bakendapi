-- CreateTable
CREATE TABLE "AdvisorConversation" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "secret" TEXT NOT NULL,
    "visitorKey" TEXT,
    "title" TEXT,
    "startedOn" TEXT,
    "messages" JSONB NOT NULL,
    "transcript" JSONB NOT NULL,
    "turns" INTEGER NOT NULL DEFAULT 0,
    "costMicros" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdvisorConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdvisorTurn" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "userId" TEXT,
    "visitorKey" TEXT,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "cacheRead" INTEGER NOT NULL DEFAULT 0,
    "cacheWrite" INTEGER NOT NULL DEFAULT 0,
    "costMicros" INTEGER NOT NULL DEFAULT 0,
    "tools" TEXT[],
    "outcome" TEXT NOT NULL DEFAULT 'ok',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdvisorTurn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdvisorGuide" (
    "id" TEXT NOT NULL DEFAULT 'guide',
    "body" TEXT NOT NULL,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdvisorGuide_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AdvisorConversation_userId_updatedAt_idx" ON "AdvisorConversation"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "AdvisorConversation_updatedAt_idx" ON "AdvisorConversation"("updatedAt");

-- CreateIndex
CREATE INDEX "AdvisorTurn_createdAt_idx" ON "AdvisorTurn"("createdAt");

-- CreateIndex
CREATE INDEX "AdvisorTurn_userId_createdAt_idx" ON "AdvisorTurn"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "AdvisorTurn_visitorKey_createdAt_idx" ON "AdvisorTurn"("visitorKey", "createdAt");

-- AddForeignKey
ALTER TABLE "AdvisorTurn" ADD CONSTRAINT "AdvisorTurn_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AdvisorConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

