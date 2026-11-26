import { CitationStyle } from '../../generated/prisma/enums';

export interface GenerationSourceRef {
  id: string;
  title: string;
  provider: string;
}

export interface GenerationEvidenceItem {
  id: string;
  sourceId: string;
  claim: string;
  extractedText: string;
  evidenceType: string | null;
  validationStatus: string;
  confidence: number | null;
  source: GenerationSourceRef;
  warning?: string;
}

export interface GenerationSection {
  id: string;
  title: string;
  position: number;
  content: string;
  citationCount: number;
}

export interface GenerateContentResponse {
  outline: {
    id: string;
    version: number;
    content: Record<string, unknown>;
  };
  sections: GenerationSection[];
  summary: {
    evidenceAvailable: number;
    evidenceUsed: number;
    insufficientEvidence: boolean;
    citationsCreated: number;
    warnings: string[];
  };
}

export interface StoredOutlineSection {
  title: string;
  level: number;
  position: number;
  summary: string;
}

export const CITATION_STYLE: CitationStyle = CitationStyle.APA;
