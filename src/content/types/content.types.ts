import { SourceContentStatus } from '../../generated/prisma/enums';

export interface ContentPage {
  pageNumber: number;
  text: string;
}

export interface RetrievedContent {
  sourceId: string;
  retrievalStatus: SourceContentStatus;
  contentType: SourceContentStatus | null;
  content: string | null;
  pages: ContentPage[] | null;
  contentUrl: string | null;
  license: string | null;
  provider: string | null;
  errorMessage: string | null;
}

export interface SourceForRetrieval {
  id: string;
  url: string;
  doi: string | null;
  abstract: string | null;
  publisher: string | null;
  sourceName: string | null;
  provider: string;
  rawMetadata: unknown;
}

export interface CandidateDocument {
  url: string;
  provider: string;
  license: string | null;
  kind: 'PDF' | 'HTML' | 'TEXT';
}
