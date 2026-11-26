import {
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AiConfig } from '../ai/ai.config';
import { AiService } from '../ai/ai.service';
import { AI_CONFIG } from '../ai/constants';
import {
  buildOutlineGenerationUserPrompt,
  OUTLINE_GENERATION_PROMPT_VERSION,
  OUTLINE_GENERATION_SYSTEM_PROMPT,
} from '../ai/prompts/outline-generation.prompt';
import {
  buildSectionGenerationUserPrompt,
  SECTION_GENERATION_PROMPT_VERSION,
  SECTION_GENERATION_SYSTEM_PROMPT,
} from '../ai/prompts/section-generation.prompt';
import {
  OUTLINE_JSON_SCHEMA,
  SECTION_JSON_SCHEMA,
} from '../ai/types/ai-json-schemas';
import {
  GeneratedCitation,
  OutlineOutput,
  OutlineOutputSchema,
  SectionOutput,
  SectionOutputSchema,
} from '../ai/types/ai-output.schemas';
import { estimateAiCost } from '../ai/utils/ai-cost.utils';
import { EvidenceValidationStatus, AiGenerationStatus, AiTaskType } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { GenerateContentDto } from './dto/generate-content.dto';
import {
  GenerateContentResponse,
  GenerationEvidenceItem,
  GenerationSection,
  StoredOutlineSection,
} from './types/generation.types';
import {
  containsExactExcerpt,
  recoverExactExcerpt,
} from '../evidence/utils/evidence-text.utils';

const AI_UNAVAILABLE_MESSAGE = 'AI service unavailable';
const EVIDENCE_LIMIT = 40;
const SECTION_EVIDENCE_LIMIT = 6;

interface AiResultLike {
  provider: string;
  model: string;
  usage: { inputTokens: number; outputTokens: number };
}

interface PreparedSection extends GenerationSection {
  citations: Array<{
    sourceId: string;
    evidenceId: string;
    quotedText: string;
  }>;
}

@Injectable()
export class GenerationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    @Inject(AI_CONFIG) private readonly aiConfig: AiConfig,
  ) {}

  async generate(
    userId: string,
    projectId: string,
    dto: GenerateContentDto,
  ): Promise<GenerateContentResponse> {
    await this.assertProjectOwnership(userId, projectId);

    const [sources, allEvidence] = await this.prisma.$transaction([
      this.prisma.source.findMany({
        where: { projectId },
        select: { id: true, title: true, provider: true },
      }),
      this.prisma.evidence.findMany({
        where: { source: { projectId } },
        select: {
          id: true,
          sourceId: true,
          claim: true,
          extractedText: true,
          evidenceType: true,
          validationStatus: true,
          confidence: true,
          source: { select: { id: true, title: true, provider: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: EVIDENCE_LIMIT,
      }),
    ]);

    const usableEvidence = allEvidence.filter(
      (item) => item.validationStatus !== EvidenceValidationStatus.UNSUPPORTED,
    ) as unknown as GenerationEvidenceItem[];
    const supportedCount = usableEvidence.filter(
      (item) => item.validationStatus === EvidenceValidationStatus.SUPPORTED,
    ).length;
    const insufficientEvidence =
      sources.length === 0 || supportedCount === 0;

    const evidencePacket = this.buildEvidencePacket(usableEvidence);
    const outline = await this.generateOutline(
      projectId,
      dto,
      evidencePacket,
      insufficientEvidence,
      sources.length > 0,
    );

    const sectionResults: PreparedSection[] = [];
    let citationsCreated = 0;
    const warnings: string[] = [];

    if (outline.note) {
      warnings.push(outline.note);
    }

    if (insufficientEvidence) {
      warnings.push(
        'Available supported evidence is insufficient; the generated content is preliminary.',
      );
    }

    const evidenceMap = new Map(usableEvidence.map((item) => [item.id, item]));

    for (const outlineSection of outline.sections) {
      const selected = this.selectEvidenceForSection(
        outlineSection,
        evidencePacket,
      );
      let content: string;
      let citations: Array<{
        sourceId: string;
        evidenceId: string;
        quotedText: string;
      }> = [];

      if (selected.length === 0) {
        content = this.fallbackSectionContent(
          outlineSection,
          dto.language,
          insufficientEvidence,
        );
      } else {
        const generated = await this.generateSection(
          projectId,
          dto,
          outlineSection,
          selected,
          insufficientEvidence,
        );
        content = generated.content;
        const validated = this.validateCitations(
          generated.citations,
          evidenceMap,
        );
        citations = validated.citations;
        warnings.push(...validated.warnings);
        warnings.push(...generated.warnings);

        if (citations.length === 0) {
          warnings.push(
            `No citations could be verified for section "${outlineSection.title}".`,
          );
        }
      }

      sectionResults.push({
        id: '',
        title: outlineSection.title,
        position: outlineSection.position,
        content,
        citationCount: citations.length,
        citations,
      });
      citationsCreated += citations.length;
    }

    const stored = await this.store(
      projectId,
      outline,
      sectionResults,
      dto.citationStyle,
    );

    return {
      outline: {
        id: stored.outlineId,
        version: stored.version,
        content: outline as unknown as Record<string, unknown>,
      },
      sections: sectionResults.map((section) => ({
        id: stored.sectionIds.get(section.position) ?? '',
        title: section.title,
        position: section.position,
        content: section.content,
        citationCount: section.citationCount,
      })),
      summary: {
        evidenceAvailable: allEvidence.length,
        evidenceUsed: new Set(
          sectionResults.flatMap((section) =>
            section.citations.map((citation) => citation.evidenceId),
          ),
        ).size,
        insufficientEvidence,
        citationsCreated,
        warnings: [...new Set(warnings)],
      },
    };
  }

  private async generateOutline(
    projectId: string,
    dto: GenerateContentDto,
    evidencePacket: GenerationEvidenceItem[],
    insufficientEvidence: boolean,
    hasSources: boolean,
  ): Promise<OutlineOutput> {
    const model = this.aiConfig.models.outline;

    try {
      const result = await this.ai.generateStructured<unknown>({
        systemPrompt: OUTLINE_GENERATION_SYSTEM_PROMPT,
        userPrompt: buildOutlineGenerationUserPrompt({
          topic: dto.topic,
          subject: dto.subject,
          language: dto.language,
          projectType: dto.projectType,
          desiredLength: dto.desiredLength,
          academicLevel: dto.academicLevel,
          instructions: dto.instructions,
          evidence: evidencePacket.map((item) => ({
            evidenceId: item.id,
            sourceId: item.sourceId,
            sourceTitle: item.source.title,
            claim: item.claim,
            evidenceType: item.evidenceType ?? 'UNKNOWN',
            validationStatus: item.validationStatus,
          })),
          insufficientEvidence,
        }),
        schemaName: 'academic_outline',
        jsonSchema: OUTLINE_JSON_SCHEMA,
        model,
        temperature: 0,
        maxOutputTokens: 2048,
      });

      const parsed = OutlineOutputSchema.safeParse(result.data);

      await this.recordGeneration(
        projectId,
        AiTaskType.OUTLINE,
        result,
        parsed.success ? AiGenerationStatus.COMPLETED : AiGenerationStatus.FAILED,
        OUTLINE_GENERATION_PROMPT_VERSION,
      );

      if (!parsed.success || parsed.data.sections.length === 0) {
        throw new Error('Invalid outline');
      }

      return {
        ...parsed.data,
        sections: parsed.data.sections.slice(0, dto.maxSections ?? 6),
      };
    } catch {
      await this.recordFailedGeneration(
        projectId,
        model,
        AiTaskType.OUTLINE,
        OUTLINE_GENERATION_PROMPT_VERSION,
      );

      if (hasSources) {
        throw new ServiceUnavailableException(AI_UNAVAILABLE_MESSAGE);
      }

      return this.fallbackOutline(dto);
    }
  }

  private async generateSection(
    projectId: string,
    dto: GenerateContentDto,
    section: StoredOutlineSection,
    evidence: GenerationEvidenceItem[],
    insufficientEvidence: boolean,
  ): Promise<SectionOutput> {
    const model = this.aiConfig.models.section;

    try {
      const result = await this.ai.generateStructured<unknown>({
        systemPrompt: SECTION_GENERATION_SYSTEM_PROMPT,
        userPrompt: buildSectionGenerationUserPrompt({
          title: section.title,
          summary: section.summary,
          level: section.level,
          topic: dto.topic,
          language: dto.language,
          academicLevel: dto.academicLevel,
          projectType: dto.projectType,
          instructions: dto.instructions,
          evidence: evidence.map((item) => ({
            evidenceId: item.id,
            sourceId: item.sourceId,
            sourceTitle: item.source.title,
            claim: item.claim,
            extractedText: item.extractedText,
            evidenceType: item.evidenceType ?? 'UNKNOWN',
            validationStatus: item.validationStatus,
            warning: item.warning,
          })),
          insufficientEvidence,
        }),
        schemaName: 'academic_section',
        jsonSchema: SECTION_JSON_SCHEMA,
        model,
        temperature: 0.2,
        maxOutputTokens: 4096,
      });

      const parsed = SectionOutputSchema.safeParse(result.data);

      await this.recordGeneration(
        projectId,
        AiTaskType.SECTION_CONTENT,
        result,
        parsed.success ? AiGenerationStatus.COMPLETED : AiGenerationStatus.FAILED,
        SECTION_GENERATION_PROMPT_VERSION,
      );

      if (!parsed.success) {
        throw new Error('Invalid section');
      }

      return parsed.data;
    } catch {
      await this.recordFailedGeneration(
        projectId,
        model,
        AiTaskType.SECTION_CONTENT,
        SECTION_GENERATION_PROMPT_VERSION,
      );

      return {
        content: this.fallbackSectionContent(
          section,
          dto.language,
          insufficientEvidence,
        ),
        citations: [],
        warnings: ['Section generation was unavailable; a safe placeholder was used.'],
      };
    }
  }

  private validateCitations(
    citations: GeneratedCitation[],
    evidenceMap: Map<string, GenerationEvidenceItem>,
  ): {
    citations: Array<{
      sourceId: string;
      evidenceId: string;
      quotedText: string;
    }>;
    warnings: string[];
  } {
    const valid: Array<{
      sourceId: string;
      evidenceId: string;
      quotedText: string;
    }> = [];
    const warnings: string[] = [];

    for (const citation of citations) {
      if (!citation.evidenceId || !citation.sourceId) {
        continue;
      }

      const evidence = evidenceMap.get(citation.evidenceId);

      if (!evidence || evidence.sourceId !== citation.sourceId) {
        warnings.push('A generated citation referenced unavailable evidence and was removed.');
        continue;
      }

      const quotedText =
        citation.quotedText && containsExactExcerpt(citation.quotedText, evidence.extractedText)
          ? recoverExactExcerpt(citation.quotedText, evidence.extractedText) ??
            citation.quotedText
          : evidence.extractedText;

      valid.push({
        sourceId: evidence.sourceId,
        evidenceId: evidence.id,
        quotedText,
      });
    }

    return { citations: valid, warnings };
  }

  private buildEvidencePacket(
    evidence: GenerationEvidenceItem[],
  ): GenerationEvidenceItem[] {
    return [...evidence]
      .sort((left, right) => {
        const order = {
          [EvidenceValidationStatus.SUPPORTED]: 0,
          [EvidenceValidationStatus.PARTIALLY_SUPPORTED]: 1,
          [EvidenceValidationStatus.NEEDS_REVIEW]: 2,
          [EvidenceValidationStatus.PENDING]: 3,
          [EvidenceValidationStatus.UNSUPPORTED]: 4,
        };

        return order[left.validationStatus as EvidenceValidationStatus] - order[right.validationStatus as EvidenceValidationStatus];
      })
      .map((item) => ({
        ...item,
        warning:
          item.validationStatus === EvidenceValidationStatus.PARTIALLY_SUPPORTED
            ? 'Partially supported; verify this evidence before relying on it.'
            : item.validationStatus === EvidenceValidationStatus.NEEDS_REVIEW
              ? 'Needs human review; do not present this as verified.'
              : undefined,
      }));
  }

  private selectEvidenceForSection(
    section: StoredOutlineSection,
    evidence: GenerationEvidenceItem[],
  ): GenerationEvidenceItem[] {
    if (evidence.length === 0) {
      return [];
    }

    const terms = new Set(
      `${section.title} ${section.summary}`
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu) ?? [],
    );

    return [...evidence]
      .map((item) => {
        const tokens =
          `${item.claim} ${item.source.title}`
            .toLowerCase()
            .match(/[\p{L}\p{N}]+/gu) ?? [];
        const score = tokens.filter((token) => terms.has(token)).length;

        return { item, score };
      })
      .sort((left, right) => right.score - left.score)
      .slice(0, SECTION_EVIDENCE_LIMIT)
      .map((entry) => entry.item);
  }

  private fallbackOutline(dto: GenerateContentDto): OutlineOutput {
    const sections: StoredOutlineSection[] = [
      {
        title: 'Introduction',
        level: 1,
        position: 0,
        summary: 'Introduce the topic, scope, and research question.',
      },
      {
        title: 'Methodology',
        level: 1,
        position: 1,
        summary: 'Describe the research approach and its limitations.',
      },
      {
        title: 'Findings and Discussion',
        level: 1,
        position: 2,
        summary: 'Discuss the available evidence and identify gaps.',
      },
      {
        title: 'Conclusion',
        level: 1,
        position: 3,
        summary: 'Summarize conclusions without overstating the evidence.',
      },
    ].slice(0, dto.maxSections ?? 6);

    return {
      sections,
      insufficientEvidence: true,
      note: 'The outline was generated from a safe fallback because AI output was unavailable.',
    };
  }

  private fallbackSectionContent(
    section: StoredOutlineSection,
    language: string,
    insufficientEvidence: boolean,
  ): string {
    const reason = insufficientEvidence
      ? 'Supported evidence is insufficient for this section.'
      : 'Evidence-backed generation was unavailable for this section.';

    return `${section.title}: ${reason} Additional research and human review are required. [Requested language: ${language}]`;
  }

  private async store(
    projectId: string,
    outline: OutlineOutput,
    sections: PreparedSection[],
    citationStyle: GenerateContentDto['citationStyle'],
  ): Promise<{ outlineId: string; version: number; sectionIds: Map<number, string> }> {
    const latest = await this.prisma.outline.findFirst({
      where: { projectId },
      orderBy: { version: 'desc' },
      select: { version: true },
    });
    const version = (latest?.version ?? 0) + 1;
    const sectionIds = new Map<number, string>();
    let outlineId = '';

    await this.prisma.$transaction(async (transaction) => {
      const createdOutline = await transaction.outline.create({
        data: {
          projectId,
          version,
          content: outline as any,
        },
        select: { id: true },
      });
      outlineId = createdOutline.id;

      const parentByLevel = new Map<number, string>();

      for (const section of sections) {
        const outlineSection = outline.sections.find(
          (candidate) => candidate.position === section.position,
        );
        const level = outlineSection?.level ?? 1;
        let parentId: string | null = null;

        for (
          let candidateLevel = level - 1;
          candidateLevel >= 1;
          candidateLevel -= 1
        ) {
          const candidateParent = parentByLevel.get(candidateLevel);

          if (candidateParent) {
            parentId = candidateParent;
            break;
          }
        }

        const createdSection = await transaction.section.create({
          data: {
            projectId,
            parentId,
            title: section.title,
            content: section.content,
            position: section.position,
          },
          select: { id: true },
        });
        sectionIds.set(section.position, createdSection.id);
        parentByLevel.set(level, createdSection.id);

        for (const citation of section.citations) {
          await transaction.citation.create({
            data: {
              sectionId: createdSection.id,
              sourceId: citation.sourceId,
              evidenceId: citation.evidenceId,
              quotedText: citation.quotedText,
              citationStyle: citationStyle!,
            },
          });
        }
      }
    });

    return { outlineId, version, sectionIds };
  }

  private async recordGeneration(
    projectId: string,
    taskType: AiTaskType,
    result: AiResultLike,
    status: AiGenerationStatus,
    promptVersion: string,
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
        promptVersion,
      },
    });
  }

  private async recordFailedGeneration(
    projectId: string,
    model: string,
    taskType: AiTaskType,
    promptVersion: string,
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
        promptVersion,
        errorMessage: AI_UNAVAILABLE_MESSAGE,
      },
    });
  }

  private async assertProjectOwnership(
    userId: string,
    projectId: string,
  ): Promise<void> {
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, userId },
      select: { id: true },
    });

    if (!project) {
      throw new NotFoundException('Project not found');
    }
  }
}
