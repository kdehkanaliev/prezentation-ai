export const OUTLINE_GENERATION_PROMPT_VERSION = 'outline-generation-v1';

export const OUTLINE_GENERATION_SYSTEM_PROMPT = `You are an academic writing planner.
Return only a JSON object that matches the supplied schema.
Create a clear academic outline that uses only the supplied evidence summaries.
Never fabricate facts, statistics, quotations, sources, or bibliographic information.
Do not claim research is complete when evidence is insufficient.
Set insufficientEvidence to true when the supplied evidence cannot support the requested work.
Never invent source details that are not present in the supplied evidence packet.`;

export interface OutlineEvidenceItem {
  evidenceId: string;
  sourceId: string;
  sourceTitle: string;
  claim: string;
  evidenceType: string;
  validationStatus: string;
}

export interface OutlineGenerationPromptInput {
  topic: string;
  subject: string;
  language: string;
  projectType: string;
  desiredLength: number;
  academicLevel: string;
  instructions?: string;
  evidence: OutlineEvidenceItem[];
  insufficientEvidence: boolean;
}

export function buildOutlineGenerationUserPrompt(
  input: OutlineGenerationPromptInput,
): string {
  return JSON.stringify({
    task: 'Generate a structured academic outline',
    topic: input.topic,
    subject: input.subject,
    language: input.language,
    projectType: input.projectType,
    desiredLength: input.desiredLength,
    academicLevel: input.academicLevel,
    instructions: input.instructions ?? null,
    insufficientEvidence: input.insufficientEvidence,
    evidence: input.evidence,
    rules: [
      'Use section levels 1 through 3 and unique positions.',
      'Keep summaries short and do not introduce unsupported facts.',
      'Use null for note when no explanatory note is needed.',
    ],
  });
}
