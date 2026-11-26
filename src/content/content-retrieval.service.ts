import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { SourceContentStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { ContentConfig } from './content.config';
import {
  CONTENT_CONFIG,
  HTML_TEXT_EXTRACTOR,
  PDF_TEXT_EXTRACTOR,
} from './constants';
import {
  CandidateDocument,
  ContentPage,
  RetrievedContent,
  SourceForRetrieval,
} from './types/content.types';
import {
  HtmlTextExtractor,
  PdfTextExtractor,
} from './types/content-extractors.interface';

type JsonRecord = Record<string, any>;

interface ExtractedDocument {
  text: string;
  pages: ContentPage[] | null;
}

const SOURCE_SELECT = {
  id: true,
  url: true,
  doi: true,
  abstract: true,
  publisher: true,
  sourceName: true,
  provider: true,
  rawMetadata: true,
} as const;

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonRecord)
    : {};
}

function isHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }

  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function normalizeDoi(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) {
    return null;
  }

  return value
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
    .toLowerCase();
}

function looksLikePdf(url: string): boolean {
  return new URL(url).pathname.toLowerCase().endsWith('.pdf');
}

function stripMarkup(value: string, htmlExtractor: HtmlTextExtractor): string {
  return htmlExtractor.extract(value).replace(/\u0000/g, ' ').trim();
}

@Injectable()
export class ContentRetrievalService {
  private readonly robotsCache = new Map<string, boolean>();

  constructor(
    private readonly prisma: PrismaService,
    @Inject(CONTENT_CONFIG) private readonly config: ContentConfig,
    @Inject(PDF_TEXT_EXTRACTOR)
    private readonly pdfExtractor: PdfTextExtractor,
    @Inject(HTML_TEXT_EXTRACTOR)
    private readonly htmlExtractor: HtmlTextExtractor,
  ) {}

  async retrieve(sourceId: string): Promise<RetrievedContent> {
    const cached = await this.prisma.sourceContent.findUnique({
      where: { sourceId },
    });

    if (cached) {
      return this.fromCached(sourceId, cached);
    }

    const source = await this.prisma.source.findUnique({
      where: { id: sourceId },
      select: SOURCE_SELECT,
    });

    if (!source) {
      throw new NotFoundException('Source not found');
    }

    const result = await this.retrieveFromSource(source as SourceForRetrieval);
    await this.save(sourceId, result);

    return result;
  }

  private fromCached(sourceId: string, cached: any): RetrievedContent {
    const status = cached.retrievalStatus as SourceContentStatus;
    const contentType = cached.contentType
      ? (cached.contentType as SourceContentStatus)
      : null;

    return {
      sourceId,
      retrievalStatus: status,
      contentType,
      content: cached.content ?? null,
      pages: Array.isArray(cached.pages) ? (cached.pages as ContentPage[]) : null,
      contentUrl: cached.contentUrl ?? null,
      license: cached.license ?? null,
      provider: cached.provider ?? null,
      errorMessage: cached.errorMessage ?? null,
    };
  }

  private async retrieveFromSource(
    source: SourceForRetrieval,
  ): Promise<RetrievedContent> {
    const candidates = await this.buildCandidates(source);
    let lastError: string | null = null;

    for (const candidate of candidates) {
      if (!(await this.isAllowedByRobots(candidate.url))) {
        lastError = 'Content source disallows automated retrieval';
        continue;
      }

      try {
        const extracted = await this.fetchDocument(candidate);

        if (extracted.text.length >= this.config.minContentChars) {
          return {
            sourceId: source.id,
            retrievalStatus: SourceContentStatus.FULL_TEXT,
            contentType: SourceContentStatus.FULL_TEXT,
            content: extracted.text,
            pages: extracted.pages,
            contentUrl: candidate.url,
            license: candidate.license,
            provider: candidate.provider,
            errorMessage: null,
          };
        }

        lastError = 'Retrieved content was empty or too short';
      } catch {
        lastError = 'Content location was inaccessible or unsupported';
      }
    }

    const abstract = this.findAbstract(source);

    if (abstract) {
      return {
        sourceId: source.id,
        retrievalStatus: SourceContentStatus.ABSTRACT_ONLY,
        contentType: SourceContentStatus.ABSTRACT_ONLY,
        content: abstract,
        pages: null,
        contentUrl: null,
        license: null,
        provider: source.provider,
        errorMessage: null,
      };
    }

    return {
      sourceId: source.id,
      retrievalStatus: candidates.length
        ? SourceContentStatus.UNAVAILABLE
        : SourceContentStatus.METADATA_ONLY,
      contentType: candidates.length
        ? SourceContentStatus.UNAVAILABLE
        : SourceContentStatus.METADATA_ONLY,
      content: null,
      pages: null,
      contentUrl: null,
      license: null,
      provider: source.provider,
      errorMessage: lastError,
    };
  }

  private async buildCandidates(
    source: SourceForRetrieval,
  ): Promise<CandidateDocument[]> {
    const candidates: CandidateDocument[] = [];
    const metadata = asRecord(source.rawMetadata);
    const openAlex = asRecord(metadata.open_access);
    const best = asRecord(metadata.best_oa_location);
    const primary = asRecord(metadata.primary_location);
    const locations = Array.isArray(metadata.locations)
      ? metadata.locations.map(asRecord)
      : [];
    const crossref = asRecord(metadata.message ?? metadata);

    const push = (
      url: unknown,
      provider: string,
      license: string | null,
      kind?: CandidateDocument['kind'],
    ): void => {
      if (!isHttpUrl(url)) {
        return;
      }

      const resolvedKind =
        kind ?? (looksLikePdf(url) ? 'PDF' : 'HTML');

      if (candidates.some((candidate) => candidate.url === url)) {
        return;
      }

      candidates.push({ url, provider, license, kind: resolvedKind });
    };

    if (openAlex.is_oa === true) {
      push(openAlex.oa_url, 'openalex', asRecord(openAlex.license).name ?? null);
      push(best.pdf_url, 'openalex', best.license ?? null, 'PDF');
      push(best.landing_page_url, 'openalex', best.license ?? null, 'HTML');
      push(primary.pdf_url, 'openalex', primary.license ?? null, 'PDF');
      push(primary.landing_page_url, 'openalex', primary.license ?? null, 'HTML');

      for (const location of locations) {
        push(location.pdf_url, 'openalex', location.license ?? null, 'PDF');
        push(
          location.landing_page_url,
          'openalex',
          location.license ?? null,
          'HTML',
        );
      }
    }

    const crossrefLinks = Array.isArray(crossref.link) ? crossref.link : [];

    for (const link of crossrefLinks.map(asRecord)) {
      const type = String(link['content-type'] ?? '').toLowerCase();

      if (type.includes('pdf')) {
        push(link.URL, 'crossref', null, 'PDF');
      } else if (type.includes('html')) {
        push(link.URL, 'crossref', null, 'HTML');
      }
    }

    const unpaywall = await this.findUnpaywallCandidates(source.doi);

    for (const candidate of unpaywall) {
      push(candidate.url, candidate.provider, candidate.license, candidate.kind);
    }

    const doi = normalizeDoi(source.doi);

    if (doi) {
      push(`https://doi.org/${encodeURI(doi)}`, 'doi', null, 'HTML');
    }

    return candidates;
  }

  private async findUnpaywallCandidates(
    doi: string | null,
  ): Promise<CandidateDocument[]> {
    const normalizedDoi = normalizeDoi(doi);

    if (!normalizedDoi || !this.config.unpaywallEmail) {
      return [];
    }

    const url = `${this.config.unpaywallApiUrl}/${encodeURIComponent(
      normalizedDoi,
    )}?email=${encodeURIComponent(this.config.unpaywallEmail)}`;

    try {
      const response = await this.fetchWithTimeout(url);

      if (!response.ok) {
        return [];
      }

      const data = asRecord(await response.json());

      if (data.is_oa !== true) {
        return [];
      }

      const candidates: CandidateDocument[] = [];
      const push = (value: unknown, kind: CandidateDocument['kind']): void => {
        if (!isHttpUrl(value)) {
          return;
        }

        candidates.push({
          url: value,
          provider: 'unpaywall',
          license: typeof data.license === 'string' ? data.license : null,
          kind,
        });
      };

      const best = asRecord(data.best_oa_location);
      push(best.url_for_pdf, 'PDF');
      push(best.url, 'HTML');

      const locations = Array.isArray(data.oa_locations)
        ? data.oa_locations.map(asRecord)
        : [];

      for (const location of locations) {
        push(location.url_for_pdf, 'PDF');
        push(location.url, 'HTML');
      }

      return candidates;
    } catch {
      return [];
    }
  }

  private findAbstract(source: SourceForRetrieval): string | null {
    const metadata = asRecord(source.rawMetadata);
    const crossrefAbstract = asRecord(metadata.message ?? metadata).abstract;

    const candidates = [
      source.abstract,
      typeof crossrefAbstract === 'string' ? crossrefAbstract : null,
    ];

    for (const candidate of candidates) {
      if (typeof candidate !== 'string' || !candidate.trim()) {
        continue;
      }

      const cleaned = stripMarkup(candidate, this.htmlExtractor);

      if (cleaned.length > 0) {
        return cleaned;
      }
    }

    return null;
  }

  private async fetchDocument(
    candidate: CandidateDocument,
  ): Promise<ExtractedDocument> {
    const response = await this.fetchWithTimeout(candidate.url);

    if (!response.ok) {
      throw new Error('Document request failed');
    }

    const declaredLength = Number(response.headers?.get?.('content-length') ?? 0);

    if (Number.isFinite(declaredLength) && declaredLength > this.config.maxBytes) {
      throw new Error('Document is too large');
    }

    const contentType = (
      response.headers?.get?.('content-type') ?? ''
    ).toLowerCase();
    const isPdf = candidate.kind === 'PDF' || contentType.includes('pdf');

    if (isPdf) {
      const buffer = Buffer.from(await response.arrayBuffer());

      if (buffer.byteLength > this.config.maxBytes) {
        throw new Error('Document is too large');
      }

      const extracted = await this.pdfExtractor.extract(buffer);
      return { text: extracted.text, pages: extracted.pages };
    }

    const text = await response.text();

    if (Buffer.byteLength(text, 'utf8') > this.config.maxBytes) {
      throw new Error('Document is too large');
    }

    if (
      candidate.kind === 'HTML' ||
      contentType.includes('html') ||
      contentType.includes('xml')
    ) {
      return { text: this.htmlExtractor.extract(text), pages: null };
    }

    return { text: text.trim(), pages: null };
  }

  private async isAllowedByRobots(url: string): Promise<boolean> {
    const parsed = new URL(url);
    const cached = this.robotsCache.get(parsed.origin);

    if (cached !== undefined) {
      return cached;
    }

    let allowed = true;

    try {
      const robotsUrl = new URL('/robots.txt', parsed.origin).toString();
      const response = await this.fetchWithTimeout(robotsUrl);

      if (response.status === 404 || response.status === 410) {
        allowed = true;
      } else if (!response.ok) {
        allowed = false;
      } else {
        allowed = this.parseRobots(await response.text(), parsed.pathname);
      }
    } catch {
      allowed = false;
    }

    this.robotsCache.set(parsed.origin, allowed);
    return allowed;
  }

  private parseRobots(robots: string, pathname: string): boolean {
    const agentParts = this.config.userAgent
      .toLowerCase()
      .split(/[\s/;]+/)
      .filter(Boolean);
    const groups: Array<{
      agents: string[];
      disallows: string[];
      allows: string[];
    }> = [];
    let current: { agents: string[]; disallows: string[]; allows: string[] } = {
      agents: [],
      disallows: [],
      allows: [],
    };

    for (const rawLine of robots.split(/\r?\n/)) {
      const line = rawLine.split('#')[0].trim();
      const separator = line.indexOf(':');

      if (separator < 0) {
        continue;
      }

      const key = line.slice(0, separator).trim().toLowerCase();
      const value = line.slice(separator + 1).trim();

      if (key === 'user-agent') {
        if (current.disallows.length > 0 || current.allows.length > 0) {
          groups.push(current);
          current = { agents: [], disallows: [], allows: [] };
        }

        current.agents.push(value.toLowerCase());
        continue;
      }

      if (key === 'disallow' && value) {
        current.disallows.push(value);
      }

      if (key === 'allow' && value) {
        current.allows.push(value);
      }
    }

    groups.push(current);

    let bestLength = -1;
    let bestRule = true;

    for (const group of groups) {
      const applies = group.agents.some(
        (agent) =>
          agent === '*' ||
          this.config.userAgent.toLowerCase().includes(agent) ||
          agentParts.includes(agent),
      );

      if (!applies) {
        continue;
      }

      for (const rule of group.disallows) {
        if (pathname.startsWith(rule) && rule.length > bestLength) {
          bestLength = rule.length;
          bestRule = false;
        }
      }

      for (const rule of group.allows) {
        if (pathname.startsWith(rule) && rule.length >= bestLength) {
          bestLength = rule.length;
          bestRule = true;
        }
      }
    }

    return bestRule;
  }

  private async fetchWithTimeout(
    url: string,
    init?: RequestInit,
  ): Promise<Response> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      return await fetch(url, {
        ...init,
        headers: {
          'User-Agent': this.config.userAgent,
          Accept: '*/*',
          ...(init?.headers ?? {}),
        },
        signal: controller.signal,
        redirect: 'follow',
      });
    } finally {
      clearTimeout(timeout);
    }
  }

  private async save(
    sourceId: string,
    result: RetrievedContent,
  ): Promise<void> {
    const data = {
      retrievalStatus: result.retrievalStatus,
      contentType: result.contentType,
      content: result.content,
      contentUrl: result.contentUrl,
      license: result.license,
      provider: result.provider,
      pages: result.pages ? (result.pages as any) : null,
      errorMessage: result.errorMessage,
      fetchedAt: new Date(),
    };

    await this.prisma.$transaction([
      this.prisma.sourceContent.upsert({
        where: { sourceId },
        create: { sourceId, ...data },
        update: data,
      }),
      this.prisma.source.update({
        where: { id: sourceId },
        data: {
          retrievalStatus: result.retrievalStatus,
          contentType: result.contentType,
        },
      }),
    ]);
  }
}
