export const SECTION_GENERATION_PROMPT_VERSION = 'section-generation-v1';

export const SECTION_GENERATION_SYSTEM_PROMPT = `You are an academic section writer.
Return only a JSON object that matches the supplied schema.
Write in the requested language and preserve an appropriate academic register.
Use only the supplied evidence. Never fabricate facts, statistics, quotations, sources, or bibliographic information.
Citations must use only evidenceId and sourceId values supplied in the evidence packet.
If evidence is insufficient, say so plainly in the section content and add a warning.
Never mark unsupported material as supported.`;

export interface SectionEvidenceItem {
  evidenceId: string;
  sourceId: string;
  sourceTitle: string;
  claim: string;
  extractedText: string;
  evidenceType: string;
  validationStatus: string;
  warning?: string;
}

export interface SectionGenerationPromptInput {
  title: string;
  summary: string;
  level: number;
  topic: string;
  language: string;
  academicLevel: string;
  projectType: string;
  instructions?: string;
  evidence: SectionEvidenceItem[];
  insufficientEvidence: boolean;
}

export function buildSectionGenerationUserPrompt(
  input: SectionGenerationPromptInput,
): string {
  return JSON.stringify({
    task: 'Generate one academic section',
    title: input.title,
    summary: input.summary,
    level: input.level,
    topic: input.topic,
    language: input.language,
    academicLevel: input.academicLevel,
    projectType: input.projectType,
    instructions: input.instructions ?? null,
    insufficientEvidence: input.insufficientEvidence,
    evidence: input.evidence,
    rules: [
      'quotedText in a citation must be copied from the supplied extractedText.',
      'Use null for citation fields that are unavailable.',
      'Do not include a bibliography or invented source details.',
    ],
  });
}
