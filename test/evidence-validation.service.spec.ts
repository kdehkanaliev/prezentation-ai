import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AiConfig } from '../src/ai/ai.config';
import { EvidenceAccessService } from '../src/evidence/evidence-access.service';
import { EvidenceValidationService } from '../src/evidence/evidence-validation.service';
import {
  EvidenceValidationStatus,
  SourceContentStatus,
  VerificationStatus,
} from '../src/generated/prisma/enums';

const USER_ID = 'user-1';
const PROJECT_ID = 'project-1';
const EVIDENCE_ID = 'evidence-1';
const SOURCE_ID = 'source-1';
const CONTENT =
  'Introduction. Results section. The treatment increased yield by 25 percent. Discussion follows.';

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

describe('EvidenceValidationService (unit)', () => {
  let prisma: any;
  let access: EvidenceAccessService;
  let content: any;
  let ai: any;
  let evidence: any;

  beforeEach(() => {
    evidence = {
      id: EVIDENCE_ID,
      sourceId: SOURCE_ID,
      claim: 'The treatment increased yield by 25 percent.',
      extractedText: 'The treatment increased yield by 25 percent.',
      pageNumber: 1,
      sectionTitle: 'Results section',
      verificationStatus: VerificationStatus.UNVERIFIED,
      validationStatus: EvidenceValidationStatus.PENDING,
    };
    prisma = {
      project: { findFirst: jest.fn(async () => ({ id: PROJECT_ID })) },
      evidence: {
        findFirst: jest.fn(async () => ({
          ...evidence,
          source: { id: SOURCE_ID, projectId: PROJECT_ID, title: 'Source', url: 'https://example.com' },
        })),
        update: jest.fn(async (args: any) => ({ ...evidence, ...args.data })),
      },
      aiGeneration: {
        create: jest.fn(async (args: any) => ({ id: 'generation-1', ...args.data })),
      },
    };
    access = new EvidenceAccessService(prisma);
    content = {
      retrieve: jest.fn(async () => ({
        sourceId: SOURCE_ID,
        retrievalStatus: SourceContentStatus.FULL_TEXT,
        contentType: SourceContentStatus.FULL_TEXT,
        content: CONTENT,
        pages: [{ pageNumber: 1, text: CONTENT }],
        contentUrl: null,
        license: null,
        provider: 'openalex',
        errorMessage: null,
      })),
    };
    ai = {
      providerName: 'gemini',
      generateStructured: jest.fn(async () => ({
        data: {
          assessment: 'SUPPORTED',
          explanation: 'The excerpt directly states the claim.',
          confidence: 0.92,
        },
        usage: { inputTokens: 200, outputTokens: 80 },
        provider: 'gemini',
        model: 'test-model',
      })),
    };
  });

  function service(): EvidenceValidationService {
    return new EvidenceValidationService(prisma, access, ai, content, config);
  }

  it('marks exact, traceable, well-supported evidence as supported', async () => {
    const result = await service().validateOne(USER_ID, PROJECT_ID, EVIDENCE_ID);

    expect(result.validation.status).toBe(EvidenceValidationStatus.SUPPORTED);
    expect(result.validation.traceability.exactMatch).toBe(true);
    expect(result.evidence.verificationStatus).toBe(VerificationStatus.VERIFIED);
    expect(prisma.aiGeneration.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ cost: '0.280000' }),
      }),
    );
  });

  it('does not trust the LLM when the excerpt cannot be traced', async () => {
    evidence.extractedText = 'The treatment caused an impossible 999 percent increase.';
    evidence.claim = 'The treatment caused an impossible 999 percent increase.';

    const result = await service().validateOne(USER_ID, PROJECT_ID, EVIDENCE_ID);

    expect(result.validation.status).toBe(EvidenceValidationStatus.UNSUPPORTED);
    expect(result.validation.traceability.exactMatch).toBe(false);
    expect(result.evidence.verificationStatus).toBe(VerificationStatus.REJECTED);
  });

  it('records partial support separately', async () => {
    ai.generateStructured.mockResolvedValue({
      data: {
        assessment: 'PARTIALLY_SUPPORTED',
        explanation: 'The excerpt supports part of the claim only.',
        confidence: 0.88,
      },
      usage: { inputTokens: 200, outputTokens: 80 },
      provider: 'gemini',
      model: 'test-model',
    });

    const result = await service().validateOne(USER_ID, PROJECT_ID, EVIDENCE_ID);

    expect(result.validation.status).toBe(
      EvidenceValidationStatus.PARTIALLY_SUPPORTED,
    );
    expect(result.evidence.verificationStatus).toBe(VerificationStatus.UNVERIFIED);
  });

  it('requires review when the AI provider fails but the excerpt is traceable', async () => {
    ai.generateStructured.mockRejectedValue(new Error('internal provider error'));

    const result = await service().validateOne(USER_ID, PROJECT_ID, EVIDENCE_ID);

    expect(result.validation.status).toBe(EvidenceValidationStatus.NEEDS_REVIEW);
    expect(result.validation.explanation).toContain('human review is required');
    expect(prisma.aiGeneration.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'FAILED' }),
      }),
    );
  });
});
