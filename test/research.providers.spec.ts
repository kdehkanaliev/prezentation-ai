import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { SourceType } from '../src/generated/prisma/enums';
import { CrossrefProvider } from '../src/research/providers/crossref.provider';
import { OpenAlexProvider } from '../src/research/providers/openalex.provider';
import { ResearchConfig } from '../src/research/research.config';

const config: ResearchConfig = {
  openAlexBaseUrl: 'https://api.openalex.org',
  crossrefBaseUrl: 'https://api.crossref.org',
  timeoutMs: 5000,
  defaultLimit: 20,
  maxLimit: 100,
};

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: async () => body,
  } as Response;
}

describe('Research providers (unit)', () => {
  let originalFetch: typeof fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('searches and normalizes OpenAlex works', async () => {
    globalThis.fetch = jest.fn(async () =>
      jsonResponse({
        results: [
          {
            id: 'https://openalex.org/W123',
            doi: 'https://doi.org/10.1000/OpenAlex',
            display_name: 'Machine Learning Study',
            type: 'article',
            publication_date: '2024-03-15',
            authorships: [
              { author: { display_name: 'Ada Lovelace' } },
              { author: { display_name: 'Alan Turing' } },
            ],
            primary_location: {
              landing_page_url: 'https://example.com/paper?utm_source=openalex',
              source: {
                display_name: 'Journal of Computing',
                host_organization: { name: 'ACM' },
              },
            },
            abstract_inverted_index: {
              machine: [0, 2],
              learning: [1],
            },
          },
        ],
      }),
    ) as any;

    const provider = new OpenAlexProvider(config);
    const sources = await provider.search('machine learning', 5);

    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    const requestedUrl = String((globalThis.fetch as any).mock.calls[0][0]);
    expect(requestedUrl).toContain('api.openalex.org/works');
    expect(requestedUrl).toContain('search=machine+learning');
    expect(requestedUrl).toContain('per-page=5');

    expect(sources).toHaveLength(1);
    expect(sources[0]).toEqual(
      expect.objectContaining({
        provider: 'openalex',
        externalId: 'W123',
        doi: '10.1000/openalex',
        title: 'Machine Learning Study',
        authors: ['Ada Lovelace', 'Alan Turing'],
        abstract: 'machine learning machine',
        publisher: 'ACM',
        sourceName: 'Journal of Computing',
        url: 'https://example.com/paper?utm_source=openalex',
        sourceType: SourceType.SCIENTIFIC_PAPER,
      }),
    );
    expect(sources[0].publishedAt?.toISOString()).toBe(
      '2024-03-15T00:00:00.000Z',
    );
    expect(sources[0].rawMetadata).toHaveProperty('id');
  });

  it('does not invent missing OpenAlex metadata', async () => {
    globalThis.fetch = jest.fn(async () =>
      jsonResponse({
        results: [
          {
            id: 'https://openalex.org/W456',
            display_name: 'Undated Work',
            doi: null,
            publication_date: null,
            primary_location: null,
            authorships: [],
          },
        ],
      }),
    ) as any;

    const provider = new OpenAlexProvider(config);
    const sources = await provider.search('undated work', 1);

    expect(sources).toHaveLength(1);
    expect(sources[0].doi).toBeNull();
    expect(sources[0].publisher).toBeNull();
    expect(sources[0].sourceName).toBeNull();
    expect(sources[0].publishedAt).toBeNull();
    expect(sources[0].abstract).toBeNull();
    expect(sources[0].authors).toEqual([]);
    expect(sources[0].url).toBe('https://openalex.org/W456');
  });

  it('searches and normalizes Crossref works', async () => {
    globalThis.fetch = jest.fn(async () =>
      jsonResponse({
        message: {
          items: [
            {
              DOI: 'https://doi.org/10.1234/Crossref-Test',
              URL: 'https://publisher.example/article',
              title: ['Crossref Study'],
              author: [
                { given: 'Grace', family: 'Hopper' },
                { name: 'Katherine Johnson' },
              ],
              publisher: 'Example Publisher',
              'container-title': ['Journal of Examples'],
              published: { 'date-parts': [[2023, 7, 9]] },
              type: 'journal-article',
            },
          ],
        },
      }),
    ) as any;

    const provider = new CrossrefProvider(config);
    const sources = await provider.search('crossref study', 3);

    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    const requestedUrl = String((globalThis.fetch as any).mock.calls[0][0]);
    expect(requestedUrl).toContain('api.crossref.org/works');
    expect(requestedUrl).toContain('query.bibliographic=crossref+study');
    expect(requestedUrl).toContain('rows=3');

    expect(sources).toHaveLength(1);
    expect(sources[0]).toEqual(
      expect.objectContaining({
        provider: 'crossref',
        externalId: '10.1234/crossref-test',
        doi: '10.1234/crossref-test',
        title: 'Crossref Study',
        authors: ['Grace Hopper', 'Katherine Johnson'],
        publisher: 'Example Publisher',
        sourceName: 'Journal of Examples',
        url: 'https://publisher.example/article',
        sourceType: SourceType.SCIENTIFIC_PAPER,
        abstract: null,
      }),
    );
    expect(sources[0].publishedAt?.toISOString()).toBe(
      '2023-07-09T00:00:00.000Z',
    );
  });

  it('rejects provider HTTP failures so the service can record partial failure', async () => {
    globalThis.fetch = jest.fn(async () =>
      jsonResponse({ message: 'unavailable' }, false, 503),
    ) as any;

    const provider = new CrossrefProvider(config);

    await expect(provider.search('timeout test', 1)).rejects.toThrow();
  });
});
