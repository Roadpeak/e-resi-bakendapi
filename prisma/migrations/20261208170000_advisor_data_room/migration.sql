-- AlterTable
ALTER TABLE "AdvisorTurn" ADD COLUMN     "matched" TEXT,
ADD COLUMN     "mode" TEXT NOT NULL DEFAULT 'ai',
ADD COLUMN     "question" TEXT;

-- CreateTable
CREATE TABLE "AdvisorAnswer" (
    "id" TEXT NOT NULL,
    "key" TEXT,
    "question" TEXT NOT NULL,
    "keywords" TEXT[],
    "answer" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "hits" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdvisorAnswer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AdvisorAnswer_key_key" ON "AdvisorAnswer"("key");

