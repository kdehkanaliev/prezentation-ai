-- AlterTable
ALTER TABLE "research_jobs" ADD COLUMN     "errors" JSONB,
ADD COLUMN     "foundCount" SMALLINT NOT NULL DEFAULT 0,
ADD COLUMN     "resultLimit" SMALLINT,
ADD COLUMN     "savedCount" SMALLINT NOT NULL DEFAULT 0,
ADD COLUMN     "validatedCount" SMALLINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "sources" ADD COLUMN     "abstract" TEXT,
ADD COLUMN     "authors" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "doi" VARCHAR(255),
ADD COLUMN     "externalId" VARCHAR(255),
ADD COLUMN     "provider" VARCHAR(50) NOT NULL DEFAULT 'MANUAL',
ADD COLUMN     "rawMetadata" JSONB,
ADD COLUMN     "researchJobId" UUID,
ADD COLUMN     "sourceName" VARCHAR(255),
ADD COLUMN "urlNormalized" VARCHAR(2048);

-- CreateIndex
CREATE INDEX "sources_projectId_doi_idx" ON "sources"("projectId", "doi");

-- CreateIndex
CREATE INDEX "sources_projectId_urlNormalized_idx" ON "sources"("projectId", "urlNormalized");

-- CreateIndex
CREATE INDEX "sources_projectId_provider_idx" ON "sources"("projectId", "provider");

-- CreateIndex
CREATE INDEX "sources_provider_externalId_idx" ON "sources"("provider", "externalId");

-- CreateIndex
CREATE INDEX "sources_researchJobId_idx" ON "sources"("researchJobId");

-- AddForeignKey
ALTER TABLE "sources" ADD CONSTRAINT "sources_researchJobId_fkey" FOREIGN KEY ("researchJobId") REFERENCES "research_jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
