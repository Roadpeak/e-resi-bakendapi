-- Messages e-resi sends by itself, such as "we have your message".
ALTER TABLE "SupportMessage" ADD COLUMN "automatic" BOOLEAN NOT NULL DEFAULT false;
