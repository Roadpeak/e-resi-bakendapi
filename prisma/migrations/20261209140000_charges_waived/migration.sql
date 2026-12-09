-- An admin can make one account free: no charges except production work.
ALTER TABLE "User" ADD COLUMN "chargesWaivedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "chargesWaivedUntil" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "chargesWaivedNote" TEXT;
