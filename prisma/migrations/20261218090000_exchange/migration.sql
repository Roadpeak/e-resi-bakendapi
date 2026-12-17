-- CreateEnum
CREATE TYPE "ExchangeCampaignKind" AS ENUM ('LEAD', 'SALES');

-- CreateEnum
CREATE TYPE "ExchangeCampaignStatus" AS ENUM ('DRAFT', 'FUNDED', 'ACTIVE', 'PAUSED', 'EXHAUSTED', 'COMPLETED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ExchangePartnerKind" AS ENUM ('AGENT', 'AGENCY', 'PORTAL', 'MARKETER');

-- CreateEnum
CREATE TYPE "ExchangePartnerStatus" AS ENUM ('PENDING', 'APPROVED', 'SUSPENDED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ExchangeLeadStatus" AS ENUM ('SUBMITTED', 'PENDING_VERIFICATION', 'UNDER_REVIEW', 'ACCEPTED', 'REJECTED', 'DISPUTED', 'CREDITED');

-- CreateEnum
CREATE TYPE "ExchangeProspectStatus" AS ENUM ('PENDING', 'APPROVED', 'DECLINED', 'CONTACTED', 'VIEWING', 'NEGOTIATION', 'RESERVED', 'PAYMENT', 'SOLD', 'LOST');

-- CreateEnum
CREATE TYPE "ExchangeSaleStatus" AS ENUM ('APPROVED', 'PAYABLE', 'PAID', 'REVERSED');

-- CreateEnum
CREATE TYPE "ExchangePayoutStatus" AS ENUM ('REQUESTED', 'PAID', 'FAILED', 'CANCELLED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "InvoiceKind" ADD VALUE 'EXCHANGE_FUNDING';
ALTER TYPE "InvoiceKind" ADD VALUE 'EXCHANGE_COMMISSION';

-- CreateTable
CREATE TABLE "ExchangeCampaign" (
    "id" TEXT NOT NULL,
    "kind" "ExchangeCampaignKind" NOT NULL,
    "status" "ExchangeCampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "name" TEXT NOT NULL,
    "developerId" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "unitTypeIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "currency" TEXT NOT NULL DEFAULT 'KES',
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "openToAll" BOOLEAN NOT NULL DEFAULT true,
    "allowedPartnerIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "budget" DOUBLE PRECISION,
    "costPerLead" DOUBLE PRECISION,
    "leadRequirements" JSONB,
    "fundingInvoiceId" TEXT,
    "fundedAt" TIMESTAMP(3),
    "askingPrice" DOUBLE PRECISION,
    "commissionType" TEXT NOT NULL DEFAULT 'FIXED',
    "commission" DOUBLE PRECISION,
    "conditions" TEXT,
    "inventory" INTEGER,
    "protectionDays" INTEGER NOT NULL DEFAULT 90,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExchangeCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExchangePartner" (
    "id" TEXT NOT NULL,
    "kind" "ExchangePartnerKind" NOT NULL,
    "status" "ExchangePartnerStatus" NOT NULL DEFAULT 'PENDING',
    "name" TEXT NOT NULL,
    "userId" TEXT,
    "agentProfileId" TEXT,
    "website" TEXT,
    "contactEmail" TEXT,
    "phone" TEXT,
    "description" TEXT,
    "payoutMethod" TEXT NOT NULL DEFAULT 'MPESA',
    "payoutAccount" TEXT,
    "webhookUrl" TEXT,
    "webhookSecret" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "rejectedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExchangePartner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExchangeApiKey" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "label" TEXT,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExchangeApiKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExchangeParticipation" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "acceptedTermsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExchangeParticipation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExchangeLead" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "phoneKey" TEXT NOT NULL,
    "email" TEXT,
    "message" TEXT,
    "extra" JSONB,
    "consentAt" TIMESTAMP(3),
    "source" TEXT NOT NULL DEFAULT 'API',
    "status" "ExchangeLeadStatus" NOT NULL DEFAULT 'SUBMITTED',
    "rejectReason" TEXT,
    "flags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "fee" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "inquiryId" TEXT,
    "reviewUntil" TIMESTAMP(3),
    "decidedAt" TIMESTAMP(3),
    "disputeReason" TEXT,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExchangeLead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExchangeProspect" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "phoneKey" TEXT NOT NULL,
    "email" TEXT,
    "unitLabel" TEXT,
    "notes" TEXT,
    "consentAt" TIMESTAMP(3),
    "status" "ExchangeProspectStatus" NOT NULL DEFAULT 'PENDING',
    "declineReason" TEXT,
    "flags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "protectedUntil" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "history" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExchangeProspect_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExchangeSale" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "prospectId" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "unitRef" TEXT NOT NULL,
    "buyerRef" TEXT,
    "saleAmount" DOUBLE PRECISION NOT NULL,
    "commission" DOUBLE PRECISION NOT NULL,
    "fee" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "evidence" TEXT,
    "status" "ExchangeSaleStatus" NOT NULL DEFAULT 'APPROVED',
    "confirmedById" TEXT,
    "invoiceId" TEXT,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExchangeSale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExchangePayout" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'KES',
    "method" TEXT NOT NULL,
    "account" TEXT NOT NULL,
    "status" "ExchangePayoutStatus" NOT NULL DEFAULT 'REQUESTED',
    "reference" TEXT,
    "failureReason" TEXT,
    "processedById" TEXT,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paidAt" TIMESTAMP(3),

    CONSTRAINT "ExchangePayout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LedgerTxn" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "ref" TEXT,
    "idempotencyKey" TEXT,
    "memo" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LedgerTxn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LedgerEntry" (
    "id" TEXT NOT NULL,
    "txnId" TEXT NOT NULL,
    "account" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'KES',
    "campaignId" TEXT,
    "partnerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExchangeEvent" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT,
    "actorId" TEXT,
    "kind" TEXT NOT NULL,
    "data" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExchangeEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ExchangeCampaign_developerId_idx" ON "ExchangeCampaign"("developerId");

-- CreateIndex
CREATE INDEX "ExchangeCampaign_kind_status_idx" ON "ExchangeCampaign"("kind", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ExchangePartner_userId_key" ON "ExchangePartner"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ExchangePartner_agentProfileId_key" ON "ExchangePartner"("agentProfileId");

-- CreateIndex
CREATE UNIQUE INDEX "ExchangeApiKey_prefix_key" ON "ExchangeApiKey"("prefix");

-- CreateIndex
CREATE UNIQUE INDEX "ExchangeParticipation_campaignId_partnerId_key" ON "ExchangeParticipation"("campaignId", "partnerId");

-- CreateIndex
CREATE INDEX "ExchangeLead_campaignId_status_idx" ON "ExchangeLead"("campaignId", "status");

-- CreateIndex
CREATE INDEX "ExchangeLead_phoneKey_idx" ON "ExchangeLead"("phoneKey");

-- CreateIndex
CREATE UNIQUE INDEX "ExchangeLead_partnerId_idempotencyKey_key" ON "ExchangeLead"("partnerId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "ExchangeProspect_campaignId_status_idx" ON "ExchangeProspect"("campaignId", "status");

-- CreateIndex
CREATE INDEX "ExchangeProspect_phoneKey_idx" ON "ExchangeProspect"("phoneKey");

-- CreateIndex
CREATE UNIQUE INDEX "ExchangeSale_prospectId_key" ON "ExchangeSale"("prospectId");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerTxn_idempotencyKey_key" ON "LedgerTxn"("idempotencyKey");

-- CreateIndex
CREATE INDEX "LedgerEntry_account_idx" ON "LedgerEntry"("account");

-- CreateIndex
CREATE INDEX "LedgerEntry_campaignId_idx" ON "LedgerEntry"("campaignId");

-- CreateIndex
CREATE INDEX "LedgerEntry_partnerId_idx" ON "LedgerEntry"("partnerId");

-- CreateIndex
CREATE INDEX "ExchangeEvent_campaignId_idx" ON "ExchangeEvent"("campaignId");

-- AddForeignKey
ALTER TABLE "ExchangeCampaign" ADD CONSTRAINT "ExchangeCampaign_developerId_fkey" FOREIGN KEY ("developerId") REFERENCES "DeveloperProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExchangeCampaign" ADD CONSTRAINT "ExchangeCampaign_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExchangeApiKey" ADD CONSTRAINT "ExchangeApiKey_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "ExchangePartner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExchangeParticipation" ADD CONSTRAINT "ExchangeParticipation_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "ExchangeCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExchangeParticipation" ADD CONSTRAINT "ExchangeParticipation_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "ExchangePartner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExchangeLead" ADD CONSTRAINT "ExchangeLead_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "ExchangeCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExchangeLead" ADD CONSTRAINT "ExchangeLead_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "ExchangePartner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExchangeProspect" ADD CONSTRAINT "ExchangeProspect_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "ExchangeCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExchangeProspect" ADD CONSTRAINT "ExchangeProspect_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "ExchangePartner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExchangeSale" ADD CONSTRAINT "ExchangeSale_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "ExchangeCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExchangeSale" ADD CONSTRAINT "ExchangeSale_prospectId_fkey" FOREIGN KEY ("prospectId") REFERENCES "ExchangeProspect"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExchangeSale" ADD CONSTRAINT "ExchangeSale_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "ExchangePartner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExchangePayout" ADD CONSTRAINT "ExchangePayout_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "ExchangePartner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_txnId_fkey" FOREIGN KEY ("txnId") REFERENCES "LedgerTxn"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

