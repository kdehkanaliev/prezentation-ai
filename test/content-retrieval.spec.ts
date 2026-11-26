import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { SourceContentStatus } from '../src/generated/prisma/enums';
import { ContentRetrievalService } from '../src/content/content-retrieval.service';
import { ContentConfig } from '../src/content/content.config';
import { CheerioHtmlTextExtractor } from '../src/content/providers/html-text.extractor';

const config: ContentConfig = {
  unpaywallApiUrl: 'https://api.unpaywall.org/v2',
  timeoutMs: 5000,
  maxBytes: 1024 * 1024,
  minContentChars: 20,
  userAgent: 'AIAcademicStudio/1.0',
};

function response(options: {
  status?: number;
  contentType?: string;
  body?: string | Buffer;
}): Response {
  const body = options.body ?? '';

  return {
    ok: (options.status ?? 200) >= 200 && (options.status ?? 200) < 300,
    status: options.status ?? 200,
    headers: {
      get: (key: string) =>
        key.toLowerCase() === 'content-type'
          ? options.contentType ?? null
          : null,
    },
    text: async () => (Buffer.isBuffer(body) ? body.toString('utf8') : body),
    json: async () => JSON.parse(Buffer.isBuffer(body) ? body.toString('utf8') : body),
    arrayBuffer: async () => {
      const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body);
      return buffer.buffer.slice(
        buffer.byteOffset,
        buffer.byteOffset + buffer.byteLength,
      );
    },
  } as Response;
}

function makePrisma(source: any): any {
  return {
    sourceContent: {
      findUnique: jest.fn(async () => null),
      upsert: jest.fn(async (args: any) => args.data),
    },
    source: {
      findUnique: jest.fn(async () => source),
      update: jest.fn(async (args: any) => args.data),
    },
    $transaction: jest.fn(async (argument: any) =>
      Array.isArray(argument) ? Promise.all(argument) : argument(prisma),
    ),
  };
}

let prisma: any;

describe('ContentRetrievalService (unit)', () => {
  let originalFetch: typeof fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('extracts full text from an open-access PDF', async () => {
    const source = {
      id: 'source-1',
      url: 'https://example.com/paper',
      doi: '10.1000/paper',
      abstract: null,
      publisher: null,
      sourceName: null,
      provider: 'openalex',
      rawMetadata: {
        open_access: { is_oa: true, oa_url: 'https://example.com/paper.pdf' },
      },
    };
    prisma = makePrisma(source);
    const pdfExtractor = {
      extract: jest.fn(async () => ({
        text: 'A'.repeat(300),
        pages: [{ pageNumber: 1, text: 'A'.repeat(300) }],
      })),
    };
    globalThis.fetch = jest.fn(async (input: any) => {
      const url = String(input);

      if (url.endsWith('/robots.txt')) {
        return response({ body: 'User-agent: *\nAllow: /' });
      }

      return response({
        contentType: 'application/pdf',
        body: Buffer.from('%PDF-1.7'),
      });
    }) as any;

    const service = new ContentRetrievalService(
      prisma,
      config,
      pdfExtractor as any,
      new CheerioHtmlTextExtractor(),
    );
    const result = await service.retrieve('source-1');

    expect(result.retrievalStatus).toBe(SourceContentStatus.FULL_TEXT);
    expect(result.contentType).toBe(SourceContentStatus.FULL_TEXT);
    expect(result.content).toHaveLength(300);
    expect(result.pages).toHaveLength(1);
    expect(pdfExtractor.extract).toHaveBeenCalledTimes(1);
    expect(prisma.source.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          retrievalStatus: SourceContentStatus.FULL_TEXT,
        }),
      }),
    );
  });

  it('extracts readable text from an HTML article', async () => {
    const source = {
      id: 'source-2',
      url: 'https://example.com/article',
      doi: null,
      abstract: null,
      publisher: null,
      sourceName: null,
      provider: 'openalex',
      rawMetadata: {
        open_access: {
          is_oa: true,
          oa_url: 'https://example.com/article.html',
        },
      },
    };
    prisma = makePrisma(source);
    globalThis.fetch = jest.fn(async (input: any) => {
      const url = String(input);

      if (url.endsWith('/robots.txt')) {
        return response({ body: 'User-agent: *\nAllow: /' });
      }

      return response({
        contentType: 'text/html',
        body: `<html><script>ignore()</script><article><p>${'Readable academic text. '.repeat(30)}</p></article></html>`,
      });
    }) as any;

    const service = new ContentRetrievalService(
      prisma,
      config,
      { extract: jest.fn() } as any,
      new CheerioHtmlTextExtractor(),
    );
    const result = await service.retrieve('source-2');

    expect(result.retrievalStatus).toBe(SourceContentStatus.FULL_TEXT);
    expect(result.content).toContain('Readable academic text.');
    expect(result.content).not.toContain('ignore()');
  });

  it('falls back to an abstract when no full text is available', async () => {
    const source = {
      id: 'source-3',
      url: 'https://example.com/metadata',
      doi: null,
      abstract: '<jats:p>This is the stored abstract only.</jats:p>',
      publisher: 'Example Press',
      sourceName: 'Example Journal',
      provider: 'crossref',
      rawMetadata: { message: {} },
    };
    prisma = makePrisma(source);
    globalThis.fetch = jest.fn(async () => {
      throw new Error('No external request expected');
    }) as any;

    const service = new ContentRetrievalService(
      prisma,
      config,
      { extract: jest.fn() } as any,
      new CheerioHtmlTextExtractor(),
    );
    const result = await service.retrieve('source-3');

    expect(result.retrievalStatus).toBe(SourceContentStatus.ABSTRACT_ONLY);
    expect(result.contentType).toBe(SourceContentStatus.ABSTRACT_ONLY);
    expect(result.content).toContain('This is the stored abstract only.');
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('reports unavailable content for unsupported or blocked documents', async () => {
    const source = {
      id: 'source-4',
      url: 'https://example.com/blocked',
      doi: null,
      abstract: null,
      publisher: null,
      sourceName: null,
      provider: 'openalex',
      rawMetadata: {
        open_access: {
          is_oa: true,
          oa_url: 'https://example.com/blocked.html',
        },
      },
    };
    prisma = makePrisma(source);
    globalThis.fetch = jest.fn(async (input: any) => {
      const url = String(input);

      if (url.endsWith('/robots.txt')) {
        return response({ body: 'User-agent: *\nDisallow: /' });
      }

      return response({ contentType: 'text/html', body: '<html></html>' });
    }) as any;

    const service = new ContentRetrievalService(
      prisma,
      config,
      { extract: jest.fn() } as any,
      new CheerioHtmlTextExtractor(),
    );
    const result = await service.retrieve('source-4');

    expect(result.retrievalStatus).toBe(SourceContentStatus.UNAVAILABLE);
    expect(result.content).toBeNull();
    expect(result.errorMessage).toBe(
      'Content source disallows automated retrieval',
    );
  });
});
