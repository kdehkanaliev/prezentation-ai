export const SAFE_USER_EXAMPLE = {
  id: '123e4567-e89b-12d3-a456-426614174000',
  fullName: 'Jane Doe',
  email: 'jane.doe@example.com',
  role: 'USER',
  createdAt: '2026-01-15T10:30:00.000Z',
  updatedAt: '2026-01-15T10:30:00.000Z',
};

export const REGISTER_RESPONSE_EXAMPLE = {
  user: SAFE_USER_EXAMPLE,
  accessToken: 'access-token',
};

export const LOGIN_RESPONSE_EXAMPLE = {
  user: SAFE_USER_EXAMPLE,
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
};

export const REFRESH_RESPONSE_EXAMPLE = {
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
};

export const LOGOUT_RESPONSE_EXAMPLE = {
  message: 'Logged out',
};

export const LOGOUT_ALL_RESPONSE_EXAMPLE = {
  message: 'Logged out from all sessions',
};

export const PAGINATION_EXAMPLE = {
  page: 1,
  limit: 20,
  total: 1,
  totalPages: 1,
};

export const PROJECT_DATA_EXAMPLE = {
  id: '123e4567-e89b-12d3-a456-426614174000',
  title: 'Climate Policy Presentation',
  topic: 'Climate policy in Central Asia',
  subject: 'Political science',
  language: 'en',
  projectType: 'PRESENTATION',
  status: 'DRAFT',
  createdAt: '2026-01-15T10:30:00.000Z',
  updatedAt: '2026-01-15T10:30:00.000Z',
};

export const PROJECT_RESPONSE_EXAMPLE = {
  project: PROJECT_DATA_EXAMPLE,
};

export const PROJECT_LIST_RESPONSE_EXAMPLE = {
  projects: [PROJECT_DATA_EXAMPLE],
  pagination: PAGINATION_EXAMPLE,
};

export const PROJECT_DELETED_EXAMPLE = {
  message: 'Project deleted',
};

export const RESEARCH_JOB_EXAMPLE = {
  id: '123e4567-e89b-12d3-a456-426614174000',
  status: 'COMPLETED',
  progress: 100,
  searchQuery: 'renewable energy policy',
  resultLimit: 20,
  foundCount: 20,
  validatedCount: 18,
  savedCount: 15,
  errors: [],
  startedAt: '2026-01-15T10:30:00.000Z',
  completedAt: '2026-01-15T10:31:00.000Z',
  createdAt: '2026-01-15T10:30:00.000Z',
};

export const RESEARCH_START_RESPONSE_EXAMPLE = {
  job: RESEARCH_JOB_EXAMPLE,
  summary: {
    found: 20,
    validated: 18,
    saved: 15,
    duplicates: 3,
    verified: 0,
    failedProviders: [],
  },
};

export const RESEARCH_JOBS_RESPONSE_EXAMPLE = {
  jobs: [RESEARCH_JOB_EXAMPLE],
  pagination: PAGINATION_EXAMPLE,
};

export const SOURCE_DATA_EXAMPLE = {
  id: '123e4567-e89b-12d3-a456-426614174000',
  title: 'Renewable energy outlook',
  url: 'https://example.org/article',
  doi: null,
  author: 'Jane Doe',
  authors: ['Jane Doe'],
  publisher: 'Example Publisher',
  sourceName: 'Example Journal',
  provider: 'openalex',
  externalId: 'W123456789',
  publishedAt: '2025-06-01T00:00:00.000Z',
  sourceType: 'SCIENTIFIC_PAPER',
  verificationStatus: 'UNVERIFIED',
  createdAt: '2026-01-15T10:30:00.000Z',
  updatedAt: '2026-01-15T10:30:00.000Z',
};

export const SOURCES_RESPONSE_EXAMPLE = {
  sources: [SOURCE_DATA_EXAMPLE],
  pagination: PAGINATION_EXAMPLE,
};

export const SOURCE_DETAIL_EXAMPLE = {
  ...SOURCE_DATA_EXAMPLE,
  abstract: 'An overview of renewable energy policy.',
  rawMetadata: { id: 'W123456789' },
};

export const SOURCE_RESPONSE_EXAMPLE = {
  source: SOURCE_DETAIL_EXAMPLE,
};

export const EXTRACTION_JOB_EXAMPLE = {
  id: '123e4567-e89b-12d3-a456-426614174000',
  projectId: '223e4567-e89b-12d3-a456-426614174000',
  sourceId: '323e4567-e89b-12d3-a456-426614174000',
  status: 'COMPLETED',
  progress: 100,
  evidenceCount: 4,
  errorMessage: null,
  startedAt: '2026-01-15T10:30:00.000Z',
  completedAt: '2026-01-15T10:31:00.000Z',
  createdAt: '2026-01-15T10:30:00.000Z',
};

export const EXTRACTION_START_RESPONSE_EXAMPLE = {
  job: EXTRACTION_JOB_EXAMPLE,
  summary: {
    chunksProcessed: 6,
    evidenceSaved: 4,
    duplicatesSkipped: 1,
    rejectedExtractions: 0,
    failures: 0,
    reused: false,
  },
};

export const EVIDENCE_DATA_EXAMPLE = {
  id: '423e4567-e89b-12d3-a456-426614174000',
  sourceId: '323e4567-e89b-12d3-a456-426614174000',
  claim: 'Renewable energy capacity grew steadily.',
  extractedText: 'Renewable energy capacity grew steadily between 2020 and 2025.',
  pageNumber: 3,
  sectionTitle: 'Results',
  evidenceType: 'FINDING',
  confidence: 0.92,
  verificationStatus: 'UNVERIFIED',
  validationStatus: 'PENDING',
  validationExplanation: null,
  validatedAt: null,
  createdAt: '2026-01-15T10:30:00.000Z',
};

export const EVIDENCE_LIST_RESPONSE_EXAMPLE = {
  evidence: [EVIDENCE_DATA_EXAMPLE],
  pagination: PAGINATION_EXAMPLE,
};

export const EVIDENCE_DETAIL_EXAMPLE = {
  ...EVIDENCE_DATA_EXAMPLE,
  metadata: { chunkIndex: 0 },
  validationMetadata: null,
  source: {
    id: '323e4567-e89b-12d3-a456-426614174000',
    title: 'Renewable energy outlook',
    url: 'https://example.org/article',
    doi: null,
    provider: 'openalex',
    verificationStatus: 'UNVERIFIED',
    retrievalStatus: 'FULL_TEXT',
  },
};

export const EVIDENCE_RESPONSE_EXAMPLE = {
  evidence: EVIDENCE_DETAIL_EXAMPLE,
};

export const VALIDATION_RESPONSE_EXAMPLE = {
  evidence: {
    ...EVIDENCE_DATA_EXAMPLE,
    validationStatus: 'SUPPORTED',
    validationExplanation: 'The excerpt and page reference match the source text.',
    validatedAt: '2026-01-15T10:35:00.000Z',
  },
  validation: {
    status: 'SUPPORTED',
    explanation: 'The excerpt and page reference match the source text.',
    traceability: {
      exactMatch: true,
      normalizedMatch: true,
      similarity: 1,
      pageConfirmed: true,
      sectionConfirmed: true,
    },
  },
};

export const VALIDATE_ALL_RESPONSE_EXAMPLE = {
  summary: {
    SUPPORTED: 1,
    PARTIALLY_SUPPORTED: 0,
    UNSUPPORTED: 0,
    NEEDS_REVIEW: 0,
  },
  results: [VALIDATION_RESPONSE_EXAMPLE],
};

export const GENERATE_CONTENT_RESPONSE_EXAMPLE = {
  outline: {
    id: '523e4567-e89b-12d3-a456-426614174000',
    version: 1,
    content: {
      sections: [
        {
          title: 'Introduction',
          level: 1,
          position: 0,
          summary: 'Context and research question.',
        },
      ],
      insufficientEvidence: false,
      note: null,
    },
  },
  sections: [
    {
      id: '623e4567-e89b-12d3-a456-426614174000',
      title: 'Introduction',
      position: 0,
      content: 'Generated section content with citations.',
      citationCount: 1,
    },
  ],
  summary: {
    evidenceAvailable: 4,
    evidenceUsed: 3,
    insufficientEvidence: false,
    citationsCreated: 1,
    warnings: [],
  },
};

export const VALIDATION_ERROR_EXAMPLE = {
  statusCode: 400,
  message: ['query must be longer than or equal to 3 characters'],
  error: 'Bad Request',
};

export const UNAUTHORIZED_EXAMPLE = {
  statusCode: 401,
  message: 'Unauthorized',
  error: 'Unauthorized',
};

export const unauthorizedExample = (message: string) => ({
  statusCode: 401,
  message,
  error: 'Unauthorized',
});

export const TOO_MANY_REQUESTS_EXAMPLE = {
  statusCode: 429,
  message: 'ThrottlerException: Too Many Requests',
};

export const INTERNAL_ERROR_EXAMPLE = {
  statusCode: 500,
  message: 'Internal server error',
};

export const notFoundExample = (message: string) => ({
  statusCode: 404,
  message,
  error: 'Not Found',
});

export const conflictExample = (message: string) => ({
  statusCode: 409,
  message,
  error: 'Conflict',
});

export const badRequestExample = (message: string) => ({
  statusCode: 400,
  message,
  error: 'Bad Request',
});

export const serviceUnavailableExample = (message: string) => ({
  statusCode: 503,
  message,
  error: 'Service Unavailable',
});
