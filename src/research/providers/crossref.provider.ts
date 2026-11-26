import { Inject, Injectable } from '@nestjs/common';
import { NormalizedSource, ResearchProvider } from '../interfaces/research-provider.interface';
import { CROSSREF_PROVIDER, RESEARCH_CONFIG } from '../research.constants';
import { ResearchConfig } from '../research.config';
import { fetchJson } from './http-json.client';
import {
  cleanStringArray,
  cleanText,
  isHttpUrl,
  mapSourceType,
  normalizeDoi,
  parseFullDate,
  toJsonObject,
} from '../utils/metadata.utils';

interface CrossrefAuthor {
  given?: unknown;
  family?: unknown;
  name?: unknown;
}

interface CrossrefWork {
  DOI?: unknown;
  URL?: unknown;
  title?: unknown[];
  author?: CrossrefAuthor[];
  publisher?: unknown;
  type?: unknown;
  'container-title'?: unknown[];
  published?: { 'date-parts'?: unknown[][] };
  issued?: { 'date-parts'?: unknown[][] };
}

interface CrossrefResponse {
  message?: { items?: CrossrefWork[] };
}

@Injectable()
export class CrossrefProvider implements ResearchProvider {
  readonly name = CROSSREF_PROVIDER;

  constructor(@Inject(RESEARCH_CONFIG) private readonly config: ResearchConfig) {}

  async search(query: string, limit: number): Promise<NormalizedSource[]> {
    const url = new URL(`${this.config.crossrefBaseUrl}/works`);
    url.searchParams.set('query.bibliographic', query);
    url.searchParams.set('rows', String(limit));

    if (this.config.crossrefMailto) {
      url.searchParams.set('mailto', this.config.crossrefMailto);
    }

    const userAgent = this.config.crossrefMailto
      ? `AIAcademicStudio/1.0 (mailto:${this.config.crossrefMailto})`
      : 'AIAcademicStudio/1.0 (research-engine)';
    const response = await fetchJson<CrossrefResponse>(url.toString(), {
      timeoutMs: this.config.timeoutMs,
      headers: {
        Accept: 'application/json',
        'User-Agent': userAgent,
      },
    });

    return (response.message?.items ?? [])
      .map((work) => this.normalize(work))
      .filter((source): source is NormalizedSource => source !== null);
  }

  private normalize(work: CrossrefWork): NormalizedSource | null {
    const title = cleanText(work.title?.[0], 10000);

    if (!title) {
      return null;
    }

    const doi = normalizeDoi(work.DOI);
    const workUrl = cleanText(work.URL);
    const url = isHttpUrl(workUrl)
      ? workUrl
      : doi
        ? `https://doi.org/${doi}`
        : null;

    if (!url) {
      return null;
    }

    const authors = cleanStringArray(
      (work.author ?? []).map((author) => {
        const fullName = cleanText(author.name);
        const given = cleanText(author.given);
        const family = cleanText(author.family);
        return fullName ?? [given, family].filter(Boolean).join(' ');
      }),
    );
    const publishedParts =
      work.published?.['date-parts']?.[0] ?? work.issued?.['date-parts']?.[0];

    return {
      provider: this.name,
      externalId: doi,
      doi,
      title,
      authors,
      abstract: null,
      publisher: cleanText(work.publisher, 255),
      sourceName: cleanText(work['container-title']?.[0], 255),
      publishedAt: parseFullDate(publishedParts),
      url,
      sourceType: mapSourceType(work.type),
      rawMetadata: toJsonObject(work),
    };
  }
}
