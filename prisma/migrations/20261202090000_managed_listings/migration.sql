-- CreateEnum
CREATE TYPE "ManagedListingStatus" AS ENUM ('MANAGED', 'TRANSFERRED');

-- CreateTable
CREATE TABLE "ManagedListing" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "status" "ManagedListingStatus" NOT NULL DEFAULT 'MANAGED',
    "propertyId" TEXT,
    "rentListingId" TEXT,
    "ownerName" TEXT NOT NULL,
    "contactName" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "whatsapp" TEXT,
    "website" TEXT,
    "logoUrl" TEXT,
    "about" TEXT,
    "notes" TEXT,
    "showContact" BOOLEAN NOT NULL DEFAULT true,
    "emailsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "unsubscribedAt" TIMESTAMP(3),
    "listedEmailAt" TIMESTAMP(3),
    "lastDigestAt" TIMESTAMP(3),
    "lastMilestone" INTEGER NOT NULL DEFAULT 0,
    "openedAt" TIMESTAMP(3),
    "openCount" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "transferredAt" TIMESTAMP(3),
    "transferredToId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ManagedListing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ManagedListingEmail" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "sentTo" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ManagedListingEmail_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ManagedListing_code_key" ON "ManagedListing"("code");

-- CreateIndex
CREATE UNIQUE INDEX "ManagedListing_propertyId_key" ON "ManagedListing"("propertyId");

-- CreateIndex
CREATE UNIQUE INDEX "ManagedListing_rentListingId_key" ON "ManagedListing"("rentListingId");

-- CreateIndex
CREATE INDEX "ManagedListing_status_createdAt_idx" ON "ManagedListing"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ManagedListing_email_idx" ON "ManagedListing"("email");

-- CreateIndex
CREATE INDEX "ManagedListingEmail_listingId_kind_createdAt_idx" ON "ManagedListingEmail"("listingId", "kind", "createdAt");

-- AddForeignKey
ALTER TABLE "ManagedListing" ADD CONSTRAINT "ManagedListing_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManagedListing" ADD CONSTRAINT "ManagedListing_rentListingId_fkey" FOREIGN KEY ("rentListingId") REFERENCES "RentListing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManagedListing" ADD CONSTRAINT "ManagedListing_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManagedListing" ADD CONSTRAINT "ManagedListing_transferredToId_fkey" FOREIGN KEY ("transferredToId") REFERENCES "DeveloperProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManagedListingEmail" ADD CONSTRAINT "ManagedListingEmail_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "ManagedListing"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- A development may now have no owner: e-resi lists it itself until it is
-- handed over. It still can never have two.
ALTER TABLE "Property" DROP CONSTRAINT "Property_single_owner_chk";
ALTER TABLE "Property" ADD CONSTRAINT "Property_single_owner_chk"
  CHECK (NOT ("developerId" IS NOT NULL AND "listedByAgentId" IS NOT NULL));

-- A managed listing is a development or a rental, never both or neither.
ALTER TABLE "ManagedListing" ADD CONSTRAINT "ManagedListing_one_target_chk"
  CHECK (("propertyId" IS NOT NULL) <> ("rentListingId" IS NOT NULL));
