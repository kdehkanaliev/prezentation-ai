import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AiConfig } from '../src/ai/ai.config';
import { GenerateContentDto } from '../src/generation/dto/generate-content.dto';
import { GenerationService } from '../src/generation/generation.service';
import {
  AiTaskType,
  CitationStyle,
  EvidenceValidationStatus,
  ProjectType,
} from '../src/generated/prisma/enums';

const USER_ID = 'user-1';
const PROJECT_ID = 'project-1';
const SOURCE_ID = randomUUID();
const EVIDENCE_ID = randomUUID();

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

function dto(overrides: Partial<GenerateContentDto> = {}): GenerateContentDto {
  return Object.assign(new GenerateContentDto(), {
    topic: 'Academic writing methods',
    subject: 'Education',
    language: 'en',
    projectType: ProjectType.RESEARCH_PAPER,
    desiredLength: 2000,
    academicLevel: 'undergraduate',
    citationStyle: CitationStyle.APA,
    maxSections: 2,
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

describe('GenerationService (unit)', () => {
  let prisma: any;
  let ai: any;
  let sources: any[];
  let evidence: any[];
  let citations: any[];
  let generations: any[];

  beforeEach(() => {
    sources = [
      {
        id: SOURCE_ID,
        title: 'Evidence Source',
        provider: 'openalex',
      },
    ];
    evidence = [
      {
        id: EVIDENCE_ID,
        sourceId: SOURCE_ID,
        claim: 'Structured writing improves clarity.',
        extractedText: 'Structured writing improves clarity.',
        evidenceType: 'FINDING',
        validationStatus: EvidenceValidationStatus.SUPPORTED,
        confidence: 0.9,
        source: { id: SOURCE_ID, title: 'Evidence Source', provider: 'openalex' },
      },
    ];
    citations = [];
    generations = [];

    prisma = {
      project: { findFirst: jest.fn(async () => ({ id: PROJECT_ID })) },
      source: {
        findMany: jest.fn(async () => [...sources]),
      },
      evidence: {
        findMany: jest.fn(async () => [...evidence]),
      },
      outline: {
        findFirst: jest.fn(async () => null),
        create: jest.fn(async (args: any) => ({ id: 'outline-1', ...args.data })),
      },
      section: {
        create: jest.fn(async (args: any) => ({ id: randomUUID(), ...args.data })),
      },
      citation: {
        create: jest.fn(async (args: any) => {
          citations.push(args.data);
          return { id: randomUUID(), ...args.data };
        }),
      },
      aiGeneration: {
        create: jest.fn(async (args: any) => {
          generations.push(args.data);
          return { id: randomUUID(), ...args.data };
        }),
      },
      $transaction: jest.fn(async (argument: any) =>
        Array.isArray(argument) ? Promise.all(argument) : argument(prisma),
      ),
    };
    ai = { providerName: 'gemini', generateStructured: jest.fn() };
  });

  function service(): GenerationService {
    return new GenerationService(prisma, ai, config);
  }

  it('generates an outline, sections, and validated citation relationships', async () => {
    ai.generateStructured
      .mockResolvedValueOnce(
        aiResult({
          sections: [
            { title: 'Introduction', level: 1, position: 0, summary: 'Set the context.' },
            {
              title: 'Findings',
              level: 1,
              position: 1,
              summary: 'Discuss structured writing evidence.',
            },
          ],
          insufficientEvidence: false,
          note: null,
        }),
      )
      .mockResolvedValue(
        aiResult({
          content: 'Structured writing improves clarity in academic work.',
          citations: [
            {
              evidenceId: EVIDENCE_ID,
              sourceId: SOURCE_ID,
              quotedText: 'Structured writing improves clarity.',
              claim: 'Writing structure improves clarity.',
            },
          ],
          warnings: [],
        }),
      );

    const result = await service().generate(USER_ID, PROJECT_ID, dto());

    expect(result.outline.version).toBe(1);
    expect(result.sections).toHaveLength(2);
    expect(result.summary.insufficientEvidence).toBe(false);
    expect(result.summary.citationsCreated).toBe(2);
    expect(citations).toHaveLength(2);
    expect(citations[0]).toEqual(
      expect.objectContaining({
        sourceId: SOURCE_ID,
        evidenceId: EVIDENCE_ID,
        quotedText: 'Structured writing improves clarity.',
        citationStyle: CitationStyle.APA,
      }),
    );
    expect(generations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          taskType: AiTaskType.OUTLINE,
          cost: '0.150000',
        }),
        expect.objectContaining({ taskType: AiTaskType.SECTION_CONTENT }),
      ]),
    );
  });

  it('drops citations that cannot be linked to real project evidence', async () => {
    ai.generateStructured
      .mockResolvedValueOnce(
        aiResult({
          sections: [
            { title: 'Introduction', level: 1, position: 0, summary: 'Set the context.' },
          ],
          insufficientEvidence: false,
          note: null,
        }),
      )
      .mockResolvedValue(
        aiResult({
          content: 'A cautious discussion.',
          citations: [
            {
              evidenceId: randomUUID(),
              sourceId: SOURCE_ID,
              quotedText: 'Invented evidence.',
              claim: 'Invented claim.',
            },
          ],
          warnings: [],
        }),
      );

    const result = await service().generate(USER_ID, PROJECT_ID, dto());

    expect(result.summary.citationsCreated).toBe(0);
    expect(citations).toHaveLength(0);
    expect(result.summary.warnings.join(' ')).toContain('removed');
  });

  it('returns a generic error and records failure when the AI provider fails', async () => {
    ai.generateStructured.mockRejectedValue(new Error('secret provider detail'));

    await expect(
      service().generate(USER_ID, PROJECT_ID, dto()),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    expect(generations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          taskType: AiTaskType.OUTLINE,
          status: 'FAILED',
          errorMessage: 'AI service unavailable',
        }),
      ]),
    );
  });

  it('does not pretend research is complete when evidence is insufficient', async () => {
    sources.length = 0;
    evidence.length = 0;
    ai.generateStructured.mockResolvedValueOnce(
      aiResult({
        sections: [
          {
            title: 'Preliminary Review',
            level: 1,
            position: 0,
            summary: 'Describe the evidence gap.',
          },
        ],
        insufficientEvidence: true,
        note: 'Evidence is insufficient.',
      }),
    );

    const result = await service().generate(USER_ID, PROJECT_ID, dto());

    expect(result.summary.insufficientEvidence).toBe(true);
    expect(result.summary.citationsCreated).toBe(0);
    expect(result.summary.evidenceUsed).toBe(0);
    expect(citations).toHaveLength(0);
    expect(result.sections.every((section) => section.content.includes('Supported evidence is insufficient'))).toBe(true);
    expect(result.summary.warnings.join(' ')).toContain('insufficient');
    expect(ai.generateStructured).toHaveBeenCalledTimes(1);
  });
});
