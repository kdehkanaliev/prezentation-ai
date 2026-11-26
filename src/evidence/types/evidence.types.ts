import {
  EvidenceType,
  EvidenceValidationStatus,
  VerificationStatus,
} from '../../generated/prisma/enums';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface EvidenceData {
  id: string;
  sourceId: string;
  claim: string;
  extractedText: string;
  pageNumber: number | null;
  sectionTitle: string | null;
  evidenceType: EvidenceType | null;
  confidence: number | null;
  verificationStatus: VerificationStatus;
  validationStatus: EvidenceValidationStatus;
  validationExplanation: string | null;
  validatedAt: Date | null;
  createdAt: Date;
}

export interface SourceReference {
  id: string;
  title: string;
  url: string;
  doi: string | null;
  provider: string;
  verificationStatus: VerificationStatus;
  retrievalStatus: string;
}

export interface EvidenceDetailData extends EvidenceData {
  metadata: Record<string, unknown> | null;
  validationMetadata: Record<string, unknown> | null;
  source: SourceReference;
}

export interface ExtractionJobData {
  id: string;
  projectId: string;
  sourceId: string;
  status: string;
  progress: number;
  evidenceCount: number;
  errorMessage: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
}

export interface ExtractionStartResponse {
  job: ExtractionJobData;
  summary: {
    chunksProcessed: number;
    evidenceSaved: number;
    duplicatesSkipped: number;
    rejectedExtractions: number;
    failures: number;
    reused: boolean;
  };
}

export interface EvidenceListResponse {
  evidence: EvidenceData[];
  pagination: PaginationMeta;
}

export interface EvidenceResponse {
  evidence: EvidenceDetailData;
}

export interface ValidationResponse {
  evidence: EvidenceData;
  validation: {
    status: EvidenceValidationStatus;
    explanation: string;
    traceability: {
      exactMatch: boolean;
      normalizedMatch: boolean;
      similarity: number;
      pageConfirmed: boolean | null;
      sectionConfirmed: boolean | null;
    };
  };
}

export interface ValidateAllResponse {
  summary: Record<string, number>;
  results: ValidationResponse[];
}

export const EVIDENCE_SELECT = {
  id: true,
  sourceId: true,
  claim: true,
  extractedText: true,
  pageNumber: true,
  sectionTitle: true,
  evidenceType: true,
  confidence: true,
  verificationStatus: true,
  validationStatus: true,
  validationExplanation: true,
  validatedAt: true,
  createdAt: true,
} as const;

export const EVIDENCE_DETAIL_SELECT = {
  ...EVIDENCE_SELECT,
  metadata: true,
  validationMetadata: true,
  source: {
    select: {
      id: true,
      title: true,
      url: true,
      doi: true,
      provider: true,
      verificationStatus: true,
      retrievalStatus: true,
    },
  },
} as const;

export const EXTRACTION_JOB_SELECT = {
  id: true,
  projectId: true,
  sourceId: true,
  status: true,
  progress: true,
  evidenceCount: true,
  errorMessage: true,
  startedAt: true,
  completedAt: true,
  createdAt: true,
} as const;
