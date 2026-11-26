import { Inject, Injectable } from '@nestjs/common';
import { AiConfig } from '../ai/ai.config';
import { AiService } from '../ai/ai.service';
import { AI_CONFIG } from '../ai/constants';
import {
  EVIDENCE_EXTRACTION_JSON_SCHEMA,
} from '../ai/types/ai-json-schemas';
import {
  EvidenceExtractionOutputSchema,
  ExtractedEvidence,
} from '../ai/types/ai-output.schemas';
import {
  buildEvidenceExtractionUserPrompt,
  EVIDENCE_EXTRACTION_PROMPT_VERSION,
  EVIDENCE_EXTRACTION_SYSTEM_PROMPT,
} from '../ai/prompts/evidence-extraction.prompt';
import { estimateAiCost } from '../ai/utils/ai-cost.utils';
import { ContentRetrievalService } from '../content/content-retrieval.service';
import {
  AiGenerationStatus,
  AiTaskType,
  ExtractionJobStatus,
} from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { StartEvidenceExtractionDto } from './dto/start-evidence-extraction.dto';
import { EvidenceAccessService } from './evidence-access.service';
import {
  EVIDENCE_DEFAULT_CHUNK_SIZE,
  EVIDENCE_MAX_CHUNKS,
  EVIDENCE_MAX_PER_CHUNK,
} from './evidence.constants';
import {
  EXTRACTION_JOB_SELECT,
  ExtractionJobData,
  ExtractionStartResponse,
} from './types/evidence.types';
import { chunkText } from './utils/text-chunk.utils';
import {
  containsExactExcerpt,
  hashExcerpt,
  recoverExactExcerpt,
} from './utils/evidence-text.utils';

const NO_CONTENT_MESSAGE = 'No accessible source content was found';
const PARTIAL_FAILURE_MESSAGE = 'Some extraction operations failed';
const AI_FAILURE_MESSAGE = 'AI extraction failed';

type JobUpdate = {
  status?: ExtractionJobStatus;
  progress?: number;
  evidenceCount?: number;
  errorMessage?: string | null;
  completedAt?: Date;
};

@Injectable()
export class EvidenceExtractionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: EvidenceAccessService,
    private readonly ai: AiService,
    private readonly content: ContentRetrievalService,
    @Inject(AI_CONFIG) private readonly aiConfig: AiConfig,
  ) {}

  async extract(
    userId: string,
    projectId: string,
    sourceId: string,
    dto: StartEvidenceExtractionDto,
  ): Promise<ExtractionStartResponse> {
    await this.access.assertProjectOwnership(userId, projectId);
    const source = await this.access.assertSourceInProject(projectId, sourceId);

    const existing = await this.prisma.extractionJob.findFirst({
      where: { sourceId, status: ExtractionJobStatus.COMPLETED },
      orderBy: { createdAt: 'desc' },
      select: EXTRACTION_JOB_SELECT,
    });

    if (existing) {
      return {
        job: existing as ExtractionJobData,
        summary: {
          chunksProcessed: 0,
          evidenceSaved: existing.evidenceCount,
          duplicatesSkipped: 0,
          rejectedExtractions: 0,
          failures: 0,
          reused: true,
        },
      };
    }

    const settings = {
      chunkSize: dto.chunkSize ?? EVIDENCE_DEFAULT_CHUNK_SIZE,
      maxChunks: dto.maxChunks ?? EVIDENCE_MAX_CHUNKS,
      maxEvidencePerChunk:
        dto.maxEvidencePerChunk ?? EVIDENCE_MAX_PER_CHUNK,
    };
    const model = this.aiConfig.models.extraction;
    const job = await this.prisma.extractionJob.create({
      data: {
        projectId,
        sourceId,
        status: ExtractionJobStatus.RUNNING,
        progress: 5,
        settings: settings as any,
        promptVersion: EVIDENCE_EXTRACTION_PROMPT_VERSION,
        model,
        startedAt: new Date(),
      },
      select: EXTRACTION_JOB_SELECT,
    });

    const retrieved = await this.content.retrieve(sourceId);

    if (!retrieved.content || retrieved.content.trim().length === 0) {
      const failed = await this.updateJob(job.id, {
        status: ExtractionJobStatus.FAILED,
        progress: 100,
        errorMessage: NO_CONTENT_MESSAGE,
        completedAt: new Date(),
      });

      return this.response(failed, 0, 0, 0, 0, 0, false);
    }

    const chunks = chunkText(
      retrieved.content,
      settings.chunkSize,
      Math.min(400, Math.floor(settings.chunkSize / 10)),
      settings.maxChunks,
    );

    const hashes = new Set<string>();
    let chunksProcessed = 0;
    let evidenceSaved = 0;
    let duplicatesSkipped = 0;
    let rejectedExtractions = 0;
    let failures = 0;

    for (const chunk of chunks) {
      await this.updateJob(job.id, {
        progress: Math.min(
          90,
          10 + Math.round(((chunk.index + 1) / chunks.length) * 70),
        ),
      });

      try {
        const result = await this.ai.generateStructured<unknown>({
          systemPrompt: EVIDENCE_EXTRACTION_SYSTEM_PROMPT,
          userPrompt: buildEvidenceExtractionUserPrompt({
            sourceTitle: source.title,
            contentType: retrieved.contentType ?? 'UNKNOWN',
            chunkIndex: chunk.index,
            text: chunk.text,
          }),
          schemaName: 'evidence_extraction',
          jsonSchema: EVIDENCE_EXTRACTION_JSON_SCHEMA,
          model,
          temperature: 0,
          maxOutputTokens: 4096,
        });
        chunksProcessed += 1;
        const parsed = EvidenceExtractionOutputSchema.safeParse(result.data);

        await this.recordGeneration(
          projectId,
          AiTaskType.EVIDENCE_EXTRACTION,
          result,
          parsed.success ? AiGenerationStatus.COMPLETED : AiGenerationStatus.FAILED,
        );

        if (!parsed.success) {
          failures += 1;
          continue;
        }

        for (const item of parsed.data.evidence.slice(
          0,
          settings.maxEvidencePerChunk,
        )) {
          const outcome = await this.persistEvidence(
            projectId,
            sourceId,
            job.id,
            item,
            chunk.index,
            chunk.text,
            retrieved.pages,
            retrieved.contentType,
            hashes,
          );

          if (outcome === 'saved') {
            evidenceSaved += 1;
          } else if (outcome === 'duplicate') {
            duplicatesSkipped += 1;
          } else {
            rejectedExtractions += 1;
          }
        }
      } catch {
        failures += 1;
        await this.recordFailedGeneration(
          projectId,
          model,
          AiTaskType.EVIDENCE_EXTRACTION,
          AI_FAILURE_MESSAGE,
        );
      }
    }

    const status =
      failures > 0 && evidenceSaved === 0
        ? ExtractionJobStatus.FAILED
        : ExtractionJobStatus.COMPLETED;
    const finalJob = await this.updateJob(job.id, {
      status,
      progress: 100,
      evidenceCount: evidenceSaved,
      errorMessage: failures > 0 ? PARTIAL_FAILURE_MESSAGE : null,
      completedAt: new Date(),
    });

    return this.response(
      finalJob,
      chunksProcessed,
      evidenceSaved,
      duplicatesSkipped,
      rejectedExtractions,
      failures,
      false,
    );
  }

  private async persistEvidence(
    projectId: string,
    sourceId: string,
    jobId: string,
    item: ExtractedEvidence,
    chunkIndex: number,
    chunkTextValue: string,
    pages: Array<{ pageNumber: number; text: string }> | null,
    contentType: string | null,
    hashes: Set<string>,
  ): Promise<'saved' | 'duplicate' | 'rejected'> {
    const claim = item.claim.trim();
    const excerpt = recoverExactExcerpt(item.extractedText.trim(), chunkTextValue);

    if (
      !claim ||
      !excerpt ||
      excerpt.length > 8000 ||
      claim.length > 8000
    ) {
      return 'rejected';
    }

    const hash = hashExcerpt(sourceId, excerpt);

    if (hashes.has(hash)) {
      return 'duplicate';
    }

    const existing = await this.prisma.evidence.findFirst({
      where: { sourceId, extractedTextHash: hash },
      select: { id: true },
    });

    if (existing) {
      hashes.add(hash);
      return 'duplicate';
    }

    hashes.add(hash);

    const pageNumber = this.resolvePageNumber(item.pageNumber, excerpt, pages);
    const sectionTitle =
      item.sectionTitle &&
      containsExactExcerpt(item.sectionTitle, chunkTextValue)
        ? item.sectionTitle.trim().slice(0, 500)
        : null;

    await this.prisma.$transaction(async (transaction) => {
      await transaction.evidence.create({
        data: {
          sourceId,
          extractionJobId: jobId,
          claim,
          extractedText: excerpt,
          extractedTextHash: hash,
          pageNumber,
          sectionTitle,
          evidenceType: item.evidenceType,
          confidence: Math.min(1, Math.max(0, item.confidence)),
          chunkIndex,
          promptVersion: EVIDENCE_EXTRACTION_PROMPT_VERSION,
          metadata: {
            projectId,
            contentType,
            language: item.language,
            extractionMethod: 'LLM_STRUCTURED_OUTPUT',
          } as any,
        },
      });
    });

    return 'saved';
  }

  private resolvePageNumber(
    suggested: number | null,
    excerpt: string,
    pages: Array<{ pageNumber: number; text: string }> | null,
  ): number | null {
    if (!suggested || !pages || pages.length === 0) {
      return null;
    }

    const confirmed = pages.find((page) =>
      containsExactExcerpt(excerpt, page.text),
    );

    return confirmed?.pageNumber ?? null;
  }

  private async recordGeneration(
    projectId: string,
    taskType: AiTaskType,
    result: {
      provider: string;
      model: string;
      usage: { inputTokens: number; outputTokens: number };
    },
    status: AiGenerationStatus,
  ): Promise<void> {
    const cost = estimateAiCost(result.usage, this.aiConfig);

    await this.prisma.aiGeneration.create({
      data: {
        projectId,
        provider: result.provider,
        model: result.model,
        taskType,
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
        cost: cost.toFixed(6),
        status,
        promptVersion: EVIDENCE_EXTRACTION_PROMPT_VERSION,
      },
    });
  }

  private async recordFailedGeneration(
    projectId: string,
    model: string,
    taskType: AiTaskType,
    errorMessage: string,
  ): Promise<void> {
    await this.prisma.aiGeneration.create({
      data: {
        projectId,
        provider: this.ai.providerName,
        model,
        taskType,
        inputTokens: 0,
        outputTokens: 0,
        cost: '0',
        status: AiGenerationStatus.FAILED,
        promptVersion: EVIDENCE_EXTRACTION_PROMPT_VERSION,
        errorMessage,
      },
    });
  }

  private async updateJob(jobId: string, data: JobUpdate): Promise<any> {
    return this.prisma.extractionJob.update({
      where: { id: jobId },
      data: {
        ...(data.status ? { status: data.status } : {}),
        ...(data.progress !== undefined ? { progress: data.progress } : {}),
        ...(data.evidenceCount !== undefined
          ? { evidenceCount: data.evidenceCount }
          : {}),
        ...(data.errorMessage !== undefined
          ? { errorMessage: data.errorMessage }
          : {}),
        ...(data.completedAt ? { completedAt: data.completedAt } : {}),
      },
      select: EXTRACTION_JOB_SELECT,
    });
  }

  private response(
    job: ExtractionJobData,
    chunksProcessed: number,
    evidenceSaved: number,
    duplicatesSkipped: number,
    rejectedExtractions: number,
    failures: number,
    reused: boolean,
  ): ExtractionStartResponse {
    return {
      job,
      summary: {
        chunksProcessed,
        evidenceSaved,
        duplicatesSkipped,
        rejectedExtractions,
        failures,
        reused,
      },
    };
  }
}
