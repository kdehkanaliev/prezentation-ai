import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AiConfig } from '../src/ai/ai.config';
import { EvidenceAccessService } from '../src/evidence/evidence-access.service';
import { EvidenceExtractionService } from '../src/evidence/evidence-extraction.service';
import {
  ExtractionJobStatus,
  SourceContentStatus,
} from '../src/generated/prisma/enums';
import { hashExcerpt } from '../src/evidence/utils/evidence-text.utils';
import { StartEvidenceExtractionDto } from '../src/evidence/dto/start-evidence-extraction.dto';

const USER_ID = 'user-1';
const PROJECT_ID = 'project-1';
const SOURCE_ID = 'source-1';
const CONTENT = 'Introduction. Method. Results show a 25% increase in yield under treatment. Discussion follows.';

const config: AiConfig = {
  provider: 'gemini',
  apiKey: 'test',
  models: {
    default: 'test-model',
    extraction: 'test-model',
    validation: 'test-model',
    outline: 'test-model',
    section: 'test-model',
  },
  timeoutMs: 5000,
  maxRetries: 1,
  inputCostPer1kTokens: 1,
  outputCostPer1kTokens: 1,
};

function dto(overrides: Partial<StartEvidenceExtractionDto> = {}): StartEvidenceExtractionDto {
  return Object.assign(new StartEvidenceExtractionDto(), {
    chunkSize: 4000,
    maxChunks: 1,
    maxEvidencePerChunk: 12,
    ...overrides,
  });
}

function aiResult(data: unknown) {
  return {
    data,
    usage: { inputTokens: 100, outputTokens: 50 },
    provider: 'gemini',
    model: 'test-model',
  };
}

function evidenceItem(excerpt: string, claim = 'Treatment increased yield.') {
  return {
    claim,
    extractedText: excerpt,
    pageNumber: 3,
    sectionTitle: 'Results',
    evidenceType: 'STATISTIC',
    confidence: 0.9,
    language: 'en',
  };
}

describe('EvidenceExtractionService (unit)', () => {
  let prisma: any;
  let access: EvidenceAccessService;
  let content: any;
  let ai: any;

  beforeEach(() => {
    prisma = {
      project: {
        findFirst: jest.fn(async () => ({ id: PROJECT_ID })),
      },
      source: {
        findFirst: jest.fn(async () => ({ id: SOURCE_ID, projectId: PROJECT_ID, title: 'Test source' })),
      },
      extractionJob: {
        findFirst: jest.fn(async () => null),
        create: jest.fn(async (args: any) => ({
          ...args.data,
          id: 'job-1',
          progress: args.data.progress ?? 0,
          evidenceCount: 0,
          errorMessage: null,
          completedAt: null,
          createdAt: new Date(),
        })),
        update: jest.fn(async (args: any) => ({ ...args.data })),
      },
      evidence: {
        findFirst: jest.fn(async () => null),
        create: jest.fn(async (args: any) => ({
          id: randomUUID(),
          ...args.data,
        })),
      },
      aiGeneration: {
        create: jest.fn(async (args: any) => ({ id: randomUUID(), ...args.data })),
      },
      $transaction: jest.fn(async (argument: any) =>
        Array.isArray(argument) ? Promise.all(argument) : argument(prisma),
      ),
    };
    access = new EvidenceAccessService(prisma);
    content = {
      retrieve: jest.fn(async () => ({
        sourceId: SOURCE_ID,
        retrievalStatus: SourceContentStatus.FULL_TEXT,
        contentType: SourceContentStatus.FULL_TEXT,
        content: CONTENT,
        pages: [{ pageNumber: 1, text: CONTENT }],
        contentUrl: 'https://example.com/paper',
        license: null,
        provider: 'openalex',
        errorMessage: null,
      })),
    };
    ai = { providerName: 'gemini', generateStructured: jest.fn() };
  });

  it('saves validated exact excerpts, deduplicates, and tracks token cost', async () => {
    const existingExcerpt = 'Method.';
    prisma.evidence.findFirst.mockImplementation(async (args: any) =>
      args.where.extractedTextHash === hashExcerpt(SOURCE_ID, existingExcerpt)
        ? { id: 'existing-evidence' }
        : null,
    );
    ai.generateStructured.mockResolvedValue(
      aiResult({
        evidence: [
          evidenceItem(existingExcerpt, 'Existing method claim.'),
          evidenceItem('Results show a 25% increase in yield under treatment.'),
          evidenceItem('Results show a 25% increase in yield under treatment.'),
          evidenceItem('Results show a fabricated 99% increase.'),
        ],
      }),
    );

    const service = new EvidenceExtractionService(
      prisma,
      access,
      ai,
      content,
      config,
    );
    const result = await service.extract(USER_ID, PROJECT_ID, SOURCE_ID, dto());

    expect(result.job.status).toBe(ExtractionJobStatus.COMPLETED);
    expect(result.summary.evidenceSaved).toBe(1);
    expect(result.summary.duplicatesSkipped).toBe(2);
    expect(result.summary.rejectedExtractions).toBe(1);
    expect(prisma.evidence.create).toHaveBeenCalledTimes(1);
    expect(prisma.evidence.create.mock.calls[0][0].data.pageNumber).toBe(1);
    expect(prisma.evidence.create.mock.calls[0][0].data.sectionTitle).toBe('Results');
    expect(prisma.aiGeneration.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          cost: '0.150000',
          inputTokens: 100,
          outputTokens: 50,
        }),
      }),
    );
  });

  it('fails the job without saving evidence when the LLM response is invalid', async () => {
    ai.generateStructured.mockResolvedValue(
      aiResult({ evidence: [{ claim: 'Missing required fields' }] }),
    );
    const service = new EvidenceExtractionService(
      prisma,
      access,
      ai,
      content,
      config,
    );

    const result = await service.extract(USER_ID, PROJECT_ID, SOURCE_ID, dto());

    expect(result.job.status).toBe(ExtractionJobStatus.FAILED);
    expect(prisma.evidence.create).not.toHaveBeenCalled();
    expect(prisma.aiGeneration.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'FAILED' }),
      }),
    );
  });

  it('enforces project ownership before retrieval or AI calls', async () => {
    prisma.project.findFirst.mockResolvedValue(null);
    const service = new EvidenceExtractionService(
      prisma,
      access,
      ai,
      content,
      config,
    );

    await expect(
      service.extract(USER_ID, PROJECT_ID, SOURCE_ID, dto()),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(content.retrieve).not.toHaveBeenCalled();
    expect(ai.generateStructured).not.toHaveBeenCalled();
    expect(prisma.extractionJob.create).not.toHaveBeenCalled();
  });

  it('enforces source ownership before starting an extraction job', async () => {
    prisma.source.findFirst.mockResolvedValue(null);
    const service = new EvidenceExtractionService(
      prisma,
      access,
      ai,
      content,
      config,
    );

    await expect(
      service.extract(USER_ID, PROJECT_ID, SOURCE_ID, dto()),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.extractionJob.create).not.toHaveBeenCalled();
  });

  it('reuses a completed extraction job for idempotency', async () => {
    prisma.extractionJob.findFirst.mockResolvedValue({
      id: 'job-done',
      projectId: PROJECT_ID,
      sourceId: SOURCE_ID,
      status: ExtractionJobStatus.COMPLETED,
      progress: 100,
      evidenceCount: 3,
      errorMessage: null,
      startedAt: new Date(),
      completedAt: new Date(),
      createdAt: new Date(),
    });
    const service = new EvidenceExtractionService(
      prisma,
      access,
      ai,
      content,
      config,
    );

    const result = await service.extract(USER_ID, PROJECT_ID, SOURCE_ID, dto());

    expect(result.summary.reused).toBe(true);
    expect(result.job.id).toBe('job-done');
    expect(content.retrieve).not.toHaveBeenCalled();
    expect(ai.generateStructured).not.toHaveBeenCalled();
  });
});
