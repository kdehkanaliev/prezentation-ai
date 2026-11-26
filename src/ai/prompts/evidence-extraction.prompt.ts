export const EVIDENCE_EXTRACTION_PROMPT_VERSION = 'evidence-extraction-v1';

export const EVIDENCE_EXTRACTION_SYSTEM_PROMPT = `You are an academic evidence extraction assistant.
Return only a JSON object that matches the supplied schema.
Use only the provided source text. Never use outside knowledge.
Never fabricate facts, statistics, quotations, sources, page numbers, or section titles.
extractedText must be an exact contiguous excerpt copied from the provided source text.
If an item is not explicitly present in the text, return null for its field.
Preserve the original language of the source in claim and extractedText.
Confidence must reflect only how clearly the text supports the extraction.`;

export interface EvidenceExtractionPromptInput {
  sourceTitle: string;
  contentType: string;
  chunkIndex: number;
  text: string;
}

export function buildEvidenceExtractionUserPrompt(
  input: EvidenceExtractionPromptInput,
): string {
  return JSON.stringify({
    task: 'Extract meaningful academic evidence from the source chunk',
    sourceTitle: input.sourceTitle,
    contentType: input.contentType,
    chunkIndex: input.chunkIndex,
    rules: [
      'Return an empty evidence array if the chunk contains no useful evidence.',
      'Use null for unavailable pageNumber, sectionTitle, or language.',
      'Never invent a quotation or statistic.',
    ],
    sourceText: input.text,
  });
}
