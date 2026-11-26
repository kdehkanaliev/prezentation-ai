import {
  ResearchJobStatus,
  SourceType,
  VerificationStatus,
} from '../../generated/prisma/enums';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ProviderFailure {
  provider: string;
  message: string;
}

export interface ResearchJobData {
  id: string;
  status: ResearchJobStatus;
  progress: number;
  searchQuery: string;
  resultLimit: number | null;
  foundCount: number;
  validatedCount: number;
  savedCount: number;
  errors: ProviderFailure[] | null;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
}

export interface SourceData {
  id: string;
  title: string;
  url: string;
  doi: string | null;
  author: string | null;
  authors: string[];
  publisher: string | null;
  sourceName: string | null;
  provider: string;
  externalId: string | null;
  publishedAt: Date | null;
  sourceType: SourceType;
  verificationStatus: VerificationStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface SourceDetailData extends SourceData {
  abstract: string | null;
  rawMetadata: Record<string, unknown> | null;
}

export interface ResearchSummary {
  found: number;
  validated: number;
  saved: number;
  duplicates: number;
  verified: number;
  failedProviders: ProviderFailure[];
}

export interface ResearchStartResponse {
  job: ResearchJobData;
  summary: ResearchSummary;
}

export interface ResearchJobsResponse {
  jobs: ResearchJobData[];
  pagination: PaginationMeta;
}

export interface SourcesResponse {
  sources: SourceData[];
  pagination: PaginationMeta;
}

export interface SourceResponse {
  source: SourceDetailData;
}

export const RESEARCH_JOB_SELECT = {
  id: true,
  status: true,
  progress: true,
  searchQuery: true,
  resultLimit: true,
  foundCount: true,
  validatedCount: true,
  savedCount: true,
  errors: true,
  startedAt: true,
  completedAt: true,
  createdAt: true,
} as const;

export const SOURCE_SELECT = {
  id: true,
  title: true,
  url: true,
  doi: true,
  author: true,
  authors: true,
  publisher: true,
  sourceName: true,
  provider: true,
  externalId: true,
  publishedAt: true,
  sourceType: true,
  verificationStatus: true,
  createdAt: true,
  updatedAt: true,
} as const;

export const SOURCE_DETAIL_SELECT = {
  ...SOURCE_SELECT,
  abstract: true,
  rawMetadata: true,
} as const;
