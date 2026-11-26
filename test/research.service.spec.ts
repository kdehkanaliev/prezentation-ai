import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  ResearchJobStatus,
  SourceType,
  VerificationStatus,
} from '../src/generated/prisma/enums';
import { ListSourcesDto } from '../src/research/dto/list-sources.dto';
import { StartResearchDto } from '../src/research/dto/start-research.dto';
import {
  NormalizedSource,
  ResearchProvider,
} from '../src/research/interfaces/research-provider.interface';
import { ResearchConfig } from '../src/research/research.config';
import { ResearchService } from '../src/research/research.service';

const USER_ID = 'owner-user-id';
const PROJECT_ID = 'project-id';

const config: ResearchConfig = {
  openAlexBaseUrl: 'https://api.openalex.org',
  crossrefBaseUrl: 'https://api.crossref.org',
  timeoutMs: 5000,
  defaultLimit: 20,
  maxLimit: 100,
};

function source(overrides: Partial<NormalizedSource> = {}): NormalizedSource {
  return {
    provider: 'openalex',
    externalId: 'W1',
    doi: '10.1000/same',
    title: 'Source title',
    authors: ['Author One'],
    abstract: 'Abstract text',
    publisher: 'Publisher',
    sourceName: 'Journal',
    publishedAt: new Date('2024-01-02T00:00:00.000Z'),
    url: 'https://example.com/paper',
    sourceType: SourceType.SCIENTIFIC_PAPER,
    rawMetadata: { id: 'https://openalex.org/W1' },
    ...overrides,
  };
}

function makeProvider(
  name: string,
  results: NormalizedSource[] = [],
  shouldFail = false,
): ResearchProvider {
  return {
    name,
    search: jest.fn(async () => {
      if (shouldFail) {
        throw new Error('internal provider error');
      }

      return results;
    }),
  };
}

describe('ResearchService (unit)', () => {
  let prisma: any;
  let jobs: any[];
  let sources: any[];

  beforeEach(() => {
    jobs = [];
    sources = [];

    prisma = {
      project: {
        findFirst: jest.fn(async () => ({ id: PROJECT_ID })),
      },
      researchJob: {
        create: jest.fn(async (args: any) => {
          const job = {
            id: 'job-1',
            status: ResearchJobStatus.RUNNING,
            progress: 5,
            foundCount: 0,
            validatedCount: 0,
            savedCount: 0,
            errors: null,
            startedAt: new Date(),
            completedAt: null,
            createdAt: new Date(),
            ...args.data,
          };
          jobs.push(job);
          return { ...job };
        }),
        update: jest.fn(async (args: any) => {
          const job = jobs.find((candidate) => candidate.id === args.where.id);
          Object.assign(job, args.data);
          return { ...job };
        }),
        findMany: jest.fn(async (args: any) =>
          jobs
            .slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? jobs.length))
            .map((job) => ({ ...job })),
        ),
        count: jest.fn(async () => jobs.length),
      },
      source: {
        findFirst: jest.fn(async () => null),
        create: jest.fn(async (args: any) => {
          const item = { id: randomUUID(), ...args.data };
          sources.push(item);
          return { ...item };
        }),
        findMany: jest.fn(async (args: any) =>
          sources
            .filter((item) =>
              Object.entries(args.where).every(
                ([key, value]) => item[key] === value,
              ),
            )
            .slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? sources.length))
            .map((item) => ({ ...item })),
        ),
        count: jest.fn(async (args: any) =>
          sources.filter((item) =>
            Object.entries(args.where).every(
              ([key, value]) => item[key] === value,
            ),
          ).length,
        ),
      },
      $transaction: jest.fn(async (argument: any) =>
        Array.isArray(argument) ? Promise.all(argument) : argument(prisma),
      ),
    };
  });

  it('preserves provider results, records partial failure, and deduplicates by DOI then URL', async () => {
    const openAlex = makeProvider('openalex', [
      source(),
      source({ externalId: 'W2', doi: 'https://doi.org/10.1000/SAME' }),
      source({
        externalId: 'W3',
        doi: '10.2000/different',
        url: 'https://WWW.example.com/paper/?utm_source=test',
      }),
    ]);
    const crossref = makeProvider('crossref', [], true);
    const service = new ResearchService(prisma, [openAlex, crossref], config);
    const dto = Object.assign(new StartResearchDto(), {
      query: '  academic research  ',
      limit: 5,
    });

    const result = await service.start(USER_ID, PROJECT_ID, dto);

    expect(openAlex.search).toHaveBeenCalledWith('academic research', 5);
    expect(result.job.status).toBe(ResearchJobStatus.COMPLETED);
    expect(result.job.progress).toBe(100);
    expect(result.job.foundCount).toBe(3);
    expect(result.job.validatedCount).toBe(3);
    expect(result.job.savedCount).toBe(1);
    expect(result.job.errors).toEqual([
      { provider: 'crossref', message: 'Provider search failed' },
    ]);
    expect(result.summary).toEqual(
      expect.objectContaining({
        found: 3,
        validated: 3,
        saved: 1,
        duplicates: 2,
        verified: 0,
      }),
    );
    expect(prisma.source.create).toHaveBeenCalledTimes(1);

    const created = prisma.source.create.mock.calls[0][0].data;
    expect(created.projectId).toBe(PROJECT_ID);
    expect(created.researchJobId).toBe('job-1');
    expect(created.doi).toBe('10.1000/same');
    expect(created.urlNormalized).toBe('example.com/paper');
    expect(created.verificationStatus).toBe(VerificationStatus.UNVERIFIED);
    expect(created.provider).toBe('openalex');
    expect(created.externalId).toBe('W1');
  });

  it('marks the job failed when every provider fails without saving sources', async () => {
    const service = new ResearchService(
      prisma,
      [makeProvider('openalex', [], true), makeProvider('crossref', [], true)],
      config,
    );

    const result = await service.start(
      USER_ID,
      PROJECT_ID,
      Object.assign(new StartResearchDto(), { query: 'failed search' }),
    );

    expect(result.job.status).toBe(ResearchJobStatus.FAILED);
    expect(result.job.savedCount).toBe(0);
    expect(result.summary.failedProviders).toHaveLength(2);
    expect(prisma.source.create).not.toHaveBeenCalled();
  });

  it('enforces project ownership before starting any work', async () => {
    prisma.project.findFirst.mockResolvedValue(null);
    const provider = makeProvider('openalex', [source()]);
    const service = new ResearchService(prisma, [provider], config);

    await expect(
      service.start(
        USER_ID,
        PROJECT_ID,
        Object.assign(new StartResearchDto(), { query: 'forbidden search' }),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(provider.search).not.toHaveBeenCalled();
    expect(prisma.researchJob.create).not.toHaveBeenCalled();
    expect(prisma.source.create).not.toHaveBeenCalled();
  });

  it('paginates and filters saved sources for an owned project', async () => {
    sources.push(
      { id: randomUUID(), projectId: PROJECT_ID, provider: 'openalex', title: 'A' },
      { id: randomUUID(), projectId: PROJECT_ID, provider: 'openalex', title: 'B' },
      { id: randomUUID(), projectId: PROJECT_ID, provider: 'crossref', title: 'C' },
    );
    const service = new ResearchService(prisma, [], config);

    const result = await service.findSources(
      USER_ID,
      PROJECT_ID,
      Object.assign(new ListSourcesDto(), {
        page: 2,
        limit: 1,
        provider: 'openalex',
      }),
    );

    expect(prisma.source.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { projectId: PROJECT_ID, provider: 'openalex' },
        skip: 1,
        take: 1,
      }),
    );
    expect(result.pagination).toEqual({
      page: 2,
      limit: 1,
      total: 2,
      totalPages: 2,
    });
    expect(result.sources).toHaveLength(1);
  });

  it('does not return a source from a different project', async () => {
    prisma.source.findFirst.mockResolvedValue(null);
    const service = new ResearchService(prisma, [], config);

    await expect(
      service.findSource(USER_ID, PROJECT_ID, 'other-source-id'),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.source.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'other-source-id', projectId: PROJECT_ID },
      }),
    );
  });
});
