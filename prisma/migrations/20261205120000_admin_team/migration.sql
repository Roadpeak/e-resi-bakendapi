-- The e-resi admin team: roles and page access for invited admins.
CREATE TABLE "AdminMember" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "role" TEXT NOT NULL,
    "pages" TEXT[],
    "status" "StaffStatus" NOT NULL DEFAULT 'INVITED',
    "inviteToken" TEXT,
    "inviteExpiresAt" TIMESTAMP(3),
    "invitedById" TEXT,
    "invitedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AdminMember_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AdminMember_userId_key" ON "AdminMember"("userId");
CREATE UNIQUE INDEX "AdminMember_email_key" ON "AdminMember"("email");
CREATE UNIQUE INDEX "AdminMember_inviteToken_key" ON "AdminMember"("inviteToken");
CREATE INDEX "AdminMember_status_idx" ON "AdminMember"("status");
ALTER TABLE "AdminMember" ADD CONSTRAINT "AdminMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
