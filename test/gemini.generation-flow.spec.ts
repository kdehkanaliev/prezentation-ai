import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { randomUUID } from 'crypto';
import { AiConfig, DEFAULT_GEMINI_MODEL } from '../src/ai/ai.config';
import { AiService } from '../src/ai/ai.service';
import { GeminiProvider } from '../src/ai/providers/gemini.provider';
import {
  CitationStyle,
  EvidenceValidationStatus,
  ProjectType,
} from '../src/generated/prisma/enums';
import { GenerateContentDto } from '../src/generation/dto/generate-content.dto';
import { GenerationService } from '../src/generation/generation.service';

const USER_ID = 'user-1';
const PROJECT_ID = 'project-1';
const SOURCE_ID = randomUUID();
const EVIDENCE_ID = randomUUID();

const config: AiConfig = {
  provider: 'gemini',
  apiKey: 'test-gemini-key',
  models: {
    default: DEFAULT_GEMINI_MODEL,
    extraction: DEFAULT_GEMINI_MODEL,
    validation: DEFAULT_GEMINI_MODEL,
    outline: DEFAULT_GEMINI_MODEL,
    section: DEFAULT_GEMINI_MODEL,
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
    maxSections: 1,
    ...overrides,
  });
}

function interaction(data: unknown) {
  return {
    output_text: JSON.stringify(data),
    usage: { total_input_tokens: 100, total_output_tokens: 50 },
  };
}

type InteractionCreateMock = jest.Mock<(...args: any[]) => Promise<any>>;

describe('Gemini generation flow (integration)', () => {
  let create: InteractionCreateMock;
  let sources: any[];
  let evidence: any[];
  let citations: any[];
  let generations: any[];
  let prisma: any;
  let service: GenerationService;

  beforeEach(() => {
    sources = [
      { id: SOURCE_ID, title: 'Evidence Source', provider: 'openalex' },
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
      source: { findMany: jest.fn(async () => [...sources]) },
      evidence: { findMany: jest.fn(async () => [...evidence]) },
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

    const provider = new GeminiProvider(config);
    create = jest.fn<(...args: any[]) => Promise<any>>();
    (provider as any).client.interactions.create = create;
    service = new GenerationService(prisma, new AiService(provider), config);
  });

  it('generates an evidence-linked outline and section through Gemini', async () => {
    create
      .mockResolvedValueOnce(
        interaction({
          sections: [
            {
              title: 'Findings',
              level: 1,
              position: 0,
              summary: 'Discuss structured writing evidence.',
            },
          ],
          insufficientEvidence: false,
          note: null,
        }),
      )
      .mockResolvedValueOnce(
        interaction({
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

    const result = await service.generate(USER_ID, PROJECT_ID, dto());

    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        model: DEFAULT_GEMINI_MODEL,
        response_format: expect.objectContaining({ mime_type: 'application/json' }),
      }),
    );
    expect(create.mock.calls[1][0]).toEqual(
      expect.objectContaining({ model: DEFAULT_GEMINI_MODEL }),
    );
    expect(result.summary.insufficientEvidence).toBe(false);
    expect(result.summary.citationsCreated).toBe(1);
    expect(citations).toEqual([
      expect.objectContaining({
        sourceId: SOURCE_ID,
        evidenceId: EVIDENCE_ID,
        quotedText: 'Structured writing improves clarity.',
      }),
    ]);
    expect(generations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ provider: 'gemini', model: DEFAULT_GEMINI_MODEL }),
      ]),
    );
  });

  it('uses safe fallbacks and creates no citations when evidence is empty', async () => {
    sources.length = 0;
    evidence.length = 0;
    create.mockResolvedValueOnce(
      interaction({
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

    const result = await service.generate(USER_ID, PROJECT_ID, dto());

    expect(create).toHaveBeenCalledTimes(1);
    expect(result.summary.insufficientEvidence).toBe(true);
    expect(result.summary.citationsCreated).toBe(0);
    expect(result.summary.evidenceUsed).toBe(0);
    expect(citations).toHaveLength(0);
    expect(result.sections[0].content).toContain('Supported evidence is insufficient');
    expect(result.sections[0].content).not.toMatch(/\d+(?:\.\d+)?%/);
    expect(result.summary.warnings.join(' ')).toContain('insufficient');
  });
});
