import { SourceType } from '../../generated/prisma/enums';

export interface NormalizedSource {
  provider: string;
  externalId: string | null;
  doi: string | null;
  title: string;
  authors: string[];
  abstract: string | null;
  publisher: string | null;
  sourceName: string | null;
  publishedAt: Date | null;
  url: string;
  sourceType: SourceType;
  rawMetadata: Record<string, unknown>;
}

export interface ResearchProvider {
  readonly name: string;
  search(query: string, limit: number): Promise<NormalizedSource[]>;
}
