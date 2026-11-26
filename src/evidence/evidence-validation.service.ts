import { Inject, Injectable } from '@nestjs/common';
import { AiConfig } from '../ai/ai.config';
import { AiService } from '../ai/ai.service';
import { AI_CONFIG } from '../ai/constants';
import {
  buildEvidenceValidationUserPrompt,
  EVIDENCE_VALIDATION_PROMPT_VERSION,
  EVIDENCE_VALIDATION_SYSTEM_PROMPT,
} from '../ai/prompts/evidence-validation.prompt';
import { EVIDENCE_VALIDATION_JSON_SCHEMA } from '../ai/types/ai-json-schemas';
import {
  EvidenceValidationOutput,
  EvidenceValidationOutputSchema,
} from '../ai/types/ai-output.schemas';
import { estimateAiCost } from '../ai/utils/ai-cost.utils';
import { ContentRetrievalService } from '../content/content-retrieval.service';
import {
  AiGenerationStatus,
  AiTaskType,
  EvidenceValidationStatus,
  VerificationStatus,
} from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { ValidateAllEvidenceDto } from './dto/validate-all-evidence.dto';
import { EvidenceAccessService } from './evidence-access.service';
import { EVIDENCE_DEFAULT_VALIDATE_LIMIT } from './evidence.constants';
import {
  EVIDENCE_SELECT,
  EvidenceData,
  ValidateAllResponse,
  ValidationResponse,
} from './types/evidence.types';
import {
  containsExactExcerpt,
  excerptSimilarity,
  excerptSnippet,
} from './utils/evidence-text.utils';

const AI_FAILURE_MESSAGE = 'AI validation failed';
const NO_CONTENT_EXPLANATION =
  'Source content is unavailable; human review is required.';

interface DeterministicCheck {
  exactMatch: boolean;
  normalizedMatch: boolean;
  similarity: number;
  pageConfirmed: boolean | null;
  sectionConfirmed: boolean | null;
}

@Injectable()
export class EvidenceValidationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: EvidenceAccessService,
    private readonly ai: AiService,
    private readonly content: ContentRetrievalService,
    @Inject(AI_CONFIG) private readonly aiConfig: AiConfig,
  ) {}

  async validateOne(
    userId: string,
    projectId: string,
    evidenceId: string,
  ): Promise<ValidationResponse> {
    await this.access.assertProjectOwnership(userId, projectId);
    const evidence = await this.access.assertEvidenceInProject(
      projectId,
      evidenceId,
    );

    const retrieved = await this.content.retrieve(evidence.sourceId);

    if (!retrieved.content || retrieved.content.trim().length === 0) {
      return this.persist(
        projectId,
        evidence,
        EvidenceValidationStatus.NEEDS_REVIEW,
        NO_CONTENT_EXPLANATION,
        {
          exactMatch: false,
          normalizedMatch: false,
          similarity: 0,
          pageConfirmed: null,
          sectionConfirmed: null,
          contentType: retrieved.contentType,
          aiAssessment: null,
          aiConfidence: null,
        },
      );
    }

    const check = this.deterministicCheck(evidence, retrieved);
    const snippet = excerptSnippet(retrieved.content, evidence.extractedText);
    const model = this.aiConfig.models.validation;

    let llm: EvidenceValidationOutput | null = null;

    try {
      const result = await this.ai.generateStructured<unknown>({
        systemPrompt: EVIDENCE_VALIDATION_SYSTEM_PROMPT,
        userPrompt: buildEvidenceValidationUserPrompt({
          claim: evidence.claim,
          extractedText: evidence.extractedText,
          pageNumber: evidence.pageNumber,
          sectionTitle: evidence.sectionTitle,
          sourceText: snippet,
        }),
        schemaName: 'evidence_validation',
        jsonSchema: EVIDENCE_VALIDATION_JSON_SCHEMA,
        model,
        temperature: 0,
        maxOutputTokens: 1024,
      });

      const parsed = EvidenceValidationOutputSchema.safeParse(result.data);

      await this.recordGeneration(
        projectId,
        result,
        parsed.success ? AiGenerationStatus.COMPLETED : AiGenerationStatus.FAILED,
      );

      if (parsed.success) {
        llm = parsed.data;
      }
    } catch {
      await this.recordFailedGeneration(projectId, model);
    }

    const status = this.decideStatus(check, llm);
    const explanation = this.buildExplanation(check, llm, status);

    return this.persist(
      projectId,
      evidence,
      status,
      explanation,
      {
        ...check,
        contentType: retrieved.contentType,
        aiAssessment: llm?.assessment ?? null,
        aiConfidence: llm?.confidence ?? null,
        promptVersion: EVIDENCE_VALIDATION_PROMPT_VERSION,
        model,
      },
    );
  }

  async validateAll(
    userId: string,
    projectId: string,
    dto: ValidateAllEvidenceDto,
  ): Promise<ValidateAllResponse> {
    await this.access.assertProjectOwnership(userId, projectId);

    const pending = await this.prisma.evidence.findMany({
      where: {
        validationStatus: EvidenceValidationStatus.PENDING,
        source: { projectId },
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: dto.limit ?? EVIDENCE_DEFAULT_VALIDATE_LIMIT,
    });

    const summary: Record<string, number> = {
      SUPPORTED: 0,
      PARTIALLY_SUPPORTED: 0,
      UNSUPPORTED: 0,
      NEEDS_REVIEW: 0,
    };
    const results: ValidationResponse[] = [];

    for (const item of pending) {
      const result = await this.validateOne(userId, projectId, item.id);
      results.push(result);
      summary[result.validation.status] =
        (summary[result.validation.status] ?? 0) + 1;
    }

    return { summary, results };
  }

  private deterministicCheck(
    evidence: any,
    retrieved: { content: string | null; pages: any },
  ): DeterministicCheck {
    const content = retrieved.content ?? '';
    const pages = Array.isArray(retrieved.pages) ? retrieved.pages : [];
    const exactMatch = content.includes(evidence.extractedText);
    const normalizedMatch = containsExactExcerpt(evidence.extractedText, content);

    const pageConfirmed = evidence.pageNumber
      ? pages.some(
          (page: any) =>
            page.pageNumber === evidence.pageNumber &&
            containsExactExcerpt(evidence.extractedText, page.text),
        )
      : null;
    const sectionConfirmed = evidence.sectionTitle
      ? containsExactExcerpt(evidence.sectionTitle, content)
      : null;

    return {
      exactMatch,
      normalizedMatch,
      similarity: excerptSimilarity(evidence.extractedText, content),
      pageConfirmed,
      sectionConfirmed,
    };
  }

  private decideStatus(
    check: DeterministicCheck,
    llm: EvidenceValidationOutput | null,
  ): EvidenceValidationStatus {
    const traceable = check.normalizedMatch || check.similarity >= 0.75;

    if (!traceable) {
      return check.similarity >= 0.5
        ? EvidenceValidationStatus.NEEDS_REVIEW
        : EvidenceValidationStatus.UNSUPPORTED;
    }

    if (check.pageConfirmed === false || check.sectionConfirmed === false) {
      return EvidenceValidationStatus.NEEDS_REVIEW;
    }

    if (!llm || llm.confidence < 0.7) {
      return EvidenceValidationStatus.NEEDS_REVIEW;
    }

    if (llm.assessment === EvidenceValidationStatus.SUPPORTED) {
      return EvidenceValidationStatus.SUPPORTED;
    }

    if (llm.assessment === 'PARTIALLY_SUPPORTED') {
      return EvidenceValidationStatus.PARTIALLY_SUPPORTED;
    }

    if (llm.assessment === 'NEEDS_REVIEW') {
      return EvidenceValidationStatus.NEEDS_REVIEW;
    }

    return EvidenceValidationStatus.UNSUPPORTED;
  }

  private buildExplanation(
    check: DeterministicCheck,
    llm: EvidenceValidationOutput | null,
    status: EvidenceValidationStatus,
  ): string {
    const trace = check.exactMatch
      ? 'The excerpt matches the retrieved source text exactly.'
      : check.normalizedMatch
        ? 'The excerpt matches after whitespace and formatting normalization.'
        : `The excerpt was not found verbatim in the retrieved text; token similarity is ${check.similarity}.`;
    const location = check.pageConfirmed === false
      ? ' The recorded page location could not be confirmed.'
      : check.sectionConfirmed === false
        ? ' The recorded section location could not be confirmed.'
        : '';
    const assessment = llm
      ? ` Model assessment: ${llm.assessment}. ${llm.explanation}`
      : ' Model assessment was unavailable, so human review is required.';

    return `Final status: ${status}. ${trace}${location}${assessment}`.slice(0, 4000);
  }

  private async persist(
    projectId: string,
    evidence: any,
    status: EvidenceValidationStatus,
    explanation: string,
    metadata: Record<string, unknown>,
  ): Promise<ValidationResponse> {
    const verificationStatus =
      status === EvidenceValidationStatus.SUPPORTED
        ? VerificationStatus.VERIFIED
        : status === EvidenceValidationStatus.UNSUPPORTED
          ? VerificationStatus.REJECTED
          : VerificationStatus.UNVERIFIED;

    const updated = await this.prisma.evidence.update({
      where: { id: evidence.id },
      data: {
        validationStatus: status,
        validationExplanation: explanation,
        validationMetadata: metadata as any,
        validatedAt: new Date(),
        verificationStatus,
      },
      select: EVIDENCE_SELECT,
    });

    return {
      evidence: updated as EvidenceData,
      validation: {
        status,
        explanation,
        traceability: {
          exactMatch: Boolean(metadata.exactMatch),
          normalizedMatch: Boolean(metadata.normalizedMatch),
          similarity: Number(metadata.similarity ?? 0),
          pageConfirmed: (metadata.pageConfirmed as boolean | null) ?? null,
          sectionConfirmed:
            (metadata.sectionConfirmed as boolean | null) ?? null,
        },
      },
    };
  }

  private async recordGeneration(
    projectId: string,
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
        taskType: AiTaskType.EVIDENCE_VALIDATION,
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
        cost: cost.toFixed(6),
        status,
        promptVersion: EVIDENCE_VALIDATION_PROMPT_VERSION,
      },
    });
  }

  private async recordFailedGeneration(
    projectId: string,
    model: string,
  ): Promise<void> {
    await this.prisma.aiGeneration.create({
      data: {
        projectId,
        provider: this.ai.providerName,
        model,
        taskType: AiTaskType.EVIDENCE_VALIDATION,
        inputTokens: 0,
        outputTokens: 0,
        cost: '0',
        status: AiGenerationStatus.FAILED,
        promptVersion: EVIDENCE_VALIDATION_PROMPT_VERSION,
        errorMessage: AI_FAILURE_MESSAGE,
      },
    });
  }
}
