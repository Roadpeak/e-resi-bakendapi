-- Landlords: home owners letting their own unit or house.
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'LANDLORD';
ALTER TYPE "RentListingStatus" ADD VALUE IF NOT EXISTS 'PENDING_PAYMENT';
ALTER TYPE "InvoiceKind" ADD VALUE IF NOT EXISTS 'LANDLORD_LISTING';

ALTER TABLE "RentListing" ADD COLUMN "buildingName" TEXT;
ALTER TABLE "RentListing" ADD COLUMN "landlordFeeInvoiceId" TEXT;
ALTER TABLE "RentListing" ADD COLUMN "landlordFeePaidAt" TIMESTAMP(3);

-- Listings deleted for good, so old links still lead somewhere.
CREATE TABLE "DeletedListing" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "neighborhood" TEXT,
    "city" TEXT,
    "imageUrl" TEXT,
    "ownerName" TEXT,
    "ownerHref" TEXT,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DeletedListing_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DeletedListing_slug_key" ON "DeletedListing"("slug");
