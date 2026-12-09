-- The email as sent, so admins can read it later.
ALTER TABLE "AutomationSend" ADD COLUMN "html" TEXT;
ALTER TABLE "ManagedListingEmail" ADD COLUMN "html" TEXT;
