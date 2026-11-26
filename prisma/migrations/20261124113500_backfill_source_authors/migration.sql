-- Backfill
UPDATE "sources" SET "authors" = ARRAY["author"] WHERE "author" IS NOT NULL;
