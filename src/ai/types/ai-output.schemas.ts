import { z } from 'zod';

export const EVIDENCE_TYPES = [
  'CLAIM',
  'FACT',
  'STATISTIC',
  'FINDING',
  'DEFINITION',
  'ARGUMENT',
  'QUOTATION',
] as const;

export const VALIDATION_ASSESSMENTS = [
  'SUPPORTED',
  'PARTIALLY_SUPPORTED',
  'UNSUPPORTED',
  'NEEDS_REVIEW',
] as const;

export const ExtractedEvidenceSchema = z
  .object({
    claim: z.string().trim().min(1),
    extractedText: z.string().trim().min(1),
    pageNumber: z.number().int().positive().nullable(),
    sectionTitle: z.string().trim().min(1).nullable(),
    evidenceType: z.enum(EVIDENCE_TYPES),
    confidence: z.number().min(0).max(1),
    language: z.string().trim().min(2).nullable(),
  })
  .strict();

export const EvidenceExtractionOutputSchema = z
  .object({
    evidence: z.array(ExtractedEvidenceSchema),
  })
  .strict();

export const EvidenceValidationOutputSchema = z
  .object({
    assessment: z.enum(VALIDATION_ASSESSMENTS),
    explanation: z.string().trim().min(1),
    confidence: z.number().min(0).max(1),
  })
  .strict();

export const OutlineSectionOutputSchema = z
  .object({
    title: z.string().trim().min(1),
    level: z.number().int().min(1).max(3),
    position: z.number().int().min(0),
    summary: z.string().trim().min(1),
  })
  .strict();

export const OutlineOutputSchema = z
  .object({
    sections: z.array(OutlineSectionOutputSchema).min(1),
    insufficientEvidence: z.boolean(),
    note: z.string().trim().min(1).nullable(),
  })
  .strict();

export const GeneratedCitationSchema = z
  .object({
    evidenceId: z.string().uuid().nullable(),
    sourceId: z.string().uuid().nullable(),
    quotedText: z.string().trim().min(1).nullable(),
    claim: z.string().trim().min(1).nullable(),
  })
  .strict();

export const SectionOutputSchema = z
  .object({
    content: z.string().trim().min(1),
    citations: z.array(GeneratedCitationSchema),
    warnings: z.array(z.string().trim().min(1)),
  })
  .strict();

export type ExtractedEvidence = z.infer<typeof ExtractedEvidenceSchema>;
export type EvidenceExtractionOutput = z.infer<
  typeof EvidenceExtractionOutputSchema
>;
export type EvidenceValidationOutput = z.infer<
  typeof EvidenceValidationOutputSchema
>;
export type OutlineSectionOutput = z.infer<typeof OutlineSectionOutputSchema>;
export type OutlineOutput = z.infer<typeof OutlineOutputSchema>;
export type GeneratedCitation = z.infer<typeof GeneratedCitationSchema>;
export type SectionOutput = z.infer<typeof SectionOutputSchema>;
