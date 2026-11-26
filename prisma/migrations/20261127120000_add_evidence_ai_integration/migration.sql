-- CreateEnum
CREATE TYPE "SourceContentStatus" AS ENUM ('FULL_TEXT', 'ABSTRACT_ONLY', 'METADATA_ONLY', 'UNAVAILABLE');
CREATE TYPE "EvidenceType" AS ENUM ('CLAIM', 'FACT', 'STATISTIC', 'FINDING', 'DEFINITION', 'ARGUMENT', 'QUOTATION');
CREATE TYPE "EvidenceValidationStatus" AS ENUM ('PENDING', 'SUPPORTED', 'PARTIALLY_SUPPORTED', 'UNSUPPORTED', 'NEEDS_REVIEW');
CREATE TYPE "ExtractionJobStatus" AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED');

-- AlterEnum
ALTER TYPE "AiTaskType" ADD VALUE IF NOT EXISTS 'EVIDENCE_EXTRACTION';
ALTER TYPE "AiTaskType" ADD VALUE IF NOT EXISTS 'EVIDENCE_VALIDATION';

-- AlterTable
ALTER TABLE "sources"
ADD COLUMN     "retrievalStatus" "SourceContentStatus" NOT NULL DEFAULT 'METADATA_ONLY',
ADD COLUMN     "contentType" "SourceContentStatus";

-- AlterTable
ALTER TABLE "evidence"
ADD COLUMN     "chunkIndex" INTEGER,
ADD COLUMN     "confidence" DOUBLE PRECISION,
ADD COLUMN     "evidenceType" "EvidenceType",
ADD COLUMN     "extractionJobId" UUID,
ADD COLUMN     "extractedTextHash" VARCHAR(64),
ADD COLUMN     "metadata" JSONB,
ADD COLUMN     "promptVersion" VARCHAR(50),
ADD COLUMN     "sectionTitle" VARCHAR(500),
ADD COLUMN     "validationExplanation" TEXT,
ADD COLUMN     "validationMetadata" JSONB,
ADD COLUMN     "validationStatus" "EvidenceValidationStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "validatedAt" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "ai_generations"
ADD COLUMN     "errorMessage" TEXT,
ADD COLUMN     "promptVersion" VARCHAR(50);

-- CreateTable
CREATE TABLE "source_contents" (
    "id" UUID NOT NULL,
    "sourceId" UUID NOT NULL,
    "retrievalStatus" "SourceContentStatus" NOT NULL,
    "contentType" "SourceContentStatus",
    "content" TEXT,
    "contentUrl" TEXT,
    "license" VARCHAR(255),
    "provider" VARCHAR(50),
    "pages" JSONB,
    "errorMessage" TEXT,
    "fetchedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "source_contents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "extraction_jobs" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "sourceId" UUID NOT NULL,
    "status" "ExtractionJobStatus" NOT NULL DEFAULT 'PENDING',
    "progress" SMALLINT NOT NULL DEFAULT 0,
    "settings" JSONB,
    "evidenceCount" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "promptVersion" VARCHAR(50),
    "model" VARCHAR(100),
    "startedAt" TIMESTAMPTZ(6),
    "completedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "extraction_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "source_contents_sourceId_key" ON "source_contents"("sourceId");
CREATE INDEX "source_contents_retrievalStatus_idx" ON "source_contents"("retrievalStatus");
CREATE INDEX "source_contents_contentType_idx" ON "source_contents"("contentType");
CREATE INDEX "source_contents_fetchedAt_idx" ON "source_contents"("fetchedAt");

-- CreateIndex
CREATE INDEX "extraction_jobs_projectId_idx" ON "extraction_jobs"("projectId");
CREATE INDEX "extraction_jobs_projectId_sourceId_idx" ON "extraction_jobs"("projectId", "sourceId");
CREATE INDEX "extraction_jobs_status_idx" ON "extraction_jobs"("status");
CREATE INDEX "extraction_jobs_createdAt_idx" ON "extraction_jobs"("createdAt");

-- CreateIndex
CREATE INDEX "sources_projectId_retrievalStatus_idx" ON "sources"("projectId", "retrievalStatus");
CREATE INDEX "evidence_sourceId_validationStatus_idx" ON "evidence"("sourceId", "validationStatus");
CREATE INDEX "evidence_sourceId_extractedTextHash_idx" ON "evidence"("sourceId", "extractedTextHash");
CREATE INDEX "evidence_extractionJobId_idx" ON "evidence"("extractionJobId");

-- AddForeignKey
ALTER TABLE "source_contents" ADD CONSTRAINT "source_contents_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "extraction_jobs" ADD CONSTRAINT "extraction_jobs_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "extraction_jobs" ADD CONSTRAINT "extraction_jobs_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "evidence" ADD CONSTRAINT "evidence_extractionJobId_fkey" FOREIGN KEY ("extractionJobId") REFERENCES "extraction_jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
