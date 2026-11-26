export const EVIDENCE_VALIDATION_PROMPT_VERSION = 'evidence-validation-v1';

export const EVIDENCE_VALIDATION_SYSTEM_PROMPT = `You are an academic evidence validation assistant.
Your assessment is advisory, not independent proof.
Return only a JSON object that matches the supplied schema.
Decide whether the provided excerpt actually supports the provided claim.
Use only the provided source text. Never invent bibliographic data, page numbers, or facts.
If the excerpt is ambiguous or incomplete, return NEEDS_REVIEW.
Do not return SUPPORTED unless the excerpt directly supports the full claim.`;

export interface EvidenceValidationPromptInput {
  claim: string;
  extractedText: string;
  pageNumber: number | null;
  sectionTitle: string | null;
  sourceText: string;
}

export function buildEvidenceValidationUserPrompt(
  input: EvidenceValidationPromptInput,
): string {
  return JSON.stringify({
    task: 'Assess whether the excerpt supports the claim',
    claim: input.claim,
    extractedText: input.extractedText,
    pageNumber: input.pageNumber,
    sectionTitle: input.sectionTitle,
    sourceText: input.sourceText,
  });
}
