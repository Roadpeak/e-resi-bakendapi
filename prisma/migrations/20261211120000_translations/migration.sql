-- Site text translated by Claude, once per language.
CREATE TABLE "Translation" (
  "id" TEXT NOT NULL,
  "lang" TEXT NOT NULL,
  "hash" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Translation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Translation_lang_hash_key" ON "Translation"("lang", "hash");
