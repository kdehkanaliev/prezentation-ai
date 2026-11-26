import { Inject, Injectable } from '@nestjs/common';
import { SourceType } from '../../generated/prisma/enums';
import { ResearchProvider, NormalizedSource } from '../interfaces/research-provider.interface';
import { RESEARCH_CONFIG, OPENALEX_PROVIDER } from '../research.constants';
import { ResearchConfig } from '../research.config';
import { fetchJson } from './http-json.client';
import {
  cleanStringArray,
  cleanText,
  isHttpUrl,
  mapSourceType,
  normalizeDoi,
  parseFullDate,
  reconstructAbstract,
  toJsonObject,
} from '../utils/metadata.utils';

interface OpenAlexSource {
  display_name?: unknown;
  host_organization?: { name?: unknown } | null;
}

interface OpenAlexLocation {
  landing_page_url?: unknown;
  primary_location?: unknown;
  source?: OpenAlexSource | null;
}

interface OpenAlexAuthorship {
  author?: { display_name?: unknown } | null;
}

interface OpenAlexWork {
  id?: unknown;
  doi?: unknown;
  title?: unknown;
  display_name?: unknown;
  type?: unknown;
  publication_date?: unknown;
  abstract_inverted_index?: unknown;
  primary_location?: OpenAlexLocation | null;
  authorships?: OpenAlexAuthorship[] | null;
}

interface OpenAlexResponse {
  results?: OpenAlexWork[];
}

@Injectable()
export class OpenAlexProvider implements ResearchProvider {
  readonly name = OPENALEX_PROVIDER;

  constructor(@Inject(RESEARCH_CONFIG) private readonly config: ResearchConfig) {}

  async search(query: string, limit: number): Promise<NormalizedSource[]> {
    const url = new URL(`${this.config.openAlexBaseUrl}/works`);
    url.searchParams.set('search', query);
    url.searchParams.set('per-page', String(limit));
    url.searchParams.set(
      'select',
      'id,doi,title,display_name,type,publication_date,authorships,primary_location,abstract_inverted_index',
    );

    if (this.config.openAlexApiKey) {
      url.searchParams.set('api_key', this.config.openAlexApiKey);
    }

    if (this.config.openAlexMailto) {
      url.searchParams.set('mailto', this.config.openAlexMailto);
    }

    const response = await fetchJson<OpenAlexResponse>(url.toString(), {
      timeoutMs: this.config.timeoutMs,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'AIAcademicStudio/1.0 (research-engine)',
      },
    });

    return (response.results ?? [])
      .map((work) => this.normalize(work))
      .filter((source): source is NormalizedSource => source !== null);
  }

  private normalize(work: OpenAlexWork): NormalizedSource | null {
    const title =
      cleanText(work.display_name, 10000) ?? cleanText(work.title, 10000);

    if (!title) {
      return null;
    }

    const doi = normalizeDoi(work.doi);
    const landingUrl = cleanText(work.primary_location?.landing_page_url);
    const url = isHttpUrl(landingUrl)
      ? landingUrl
      : doi
        ? `https://doi.org/${doi}`
        : isHttpUrl(work.id)
          ? work.id
          : null;

    if (!url) {
      return null;
    }

    const workId = cleanText(work.id);
    const sourceName = cleanText(work.primary_location?.source?.display_name, 255);
    const publisher =
      cleanText(work.primary_location?.source?.host_organization?.name, 255) ??
      sourceName;
    const authors = cleanStringArray(
      (work.authorships ?? []).map((authorship) => authorship.author?.display_name),
    );

    return {
      provider: this.name,
      externalId: workId?.split('/').pop() ?? null,
      doi,
      title,
      authors,
      abstract: reconstructAbstract(work.abstract_inverted_index),
      publisher,
      sourceName,
      publishedAt: parseFullDate(work.publication_date),
      url,
      sourceType: mapSourceType(work.type) ?? SourceType.SCIENTIFIC_PAPER,
      rawMetadata: toJsonObject(work),
    };
  }
}
