import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import {
  ProjectStatus,
  ProjectType,
  ResearchJobStatus,
  SourceType,
  UserRole,
  VerificationStatus,
} from '../src/generated/prisma/enums';
import { PrismaService } from '../src/prisma/prisma.service';

interface FakeUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  createdAt: Date;
  updatedAt: Date;
}

interface FakeProject {
  id: string;
  userId: string;
  title: string;
  createdAt: Date;
}

interface FakeJob {
  id: string;
  projectId: string;
  status: ResearchJobStatus;
  progress: number;
  searchQuery: string;
  resultLimit: number | null;
  foundCount: number;
  validatedCount: number;
  savedCount: number;
  errors: unknown;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
}

interface FakeSource {
  id: string;
  projectId: string;
  researchJobId: string | null;
  title: string;
  url: string;
  urlNormalized: string;
  doi: string | null;
  author: string | null;
  authors: string[];
  abstract: string | null;
  publisher: string | null;
  sourceName: string | null;
  provider: string;
  externalId: string | null;
  rawMetadata: unknown;
  publishedAt: Date | null;
  sourceType: SourceType;
  verificationStatus: VerificationStatus;
  createdAt: Date;
  updatedAt: Date;
}

const users: FakeUser[] = [];
const projects: FakeProject[] = [];
const jobs: FakeJob[] = [];
const sources: FakeSource[] = [];

function pick<T extends object>(record: T, select?: Record<string, unknown>): any {
  if (!select) {
    return { ...record };
  }

  const result: Record<string, unknown> = {};

  for (const [key, include] of Object.entries(select)) {
    if (include && key in record) {
      result[key] = (record as Record<string, unknown>)[key];
    }
  }

  return result;
}

function matches(record: Record<string, any>, where: Record<string, any>): boolean {
  return Object.entries(where).every(([key, value]) => {
    if (key === 'OR' && Array.isArray(value)) {
      return value.some((condition) => matches(record, condition));
    }

    return record[key] === value;
  });
}

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: async () => body,
  } as Response;
}

const prismaMock: any = {
  user: {
    findUnique: jest.fn(async (args: any) => {
      const user = users.find(
        (candidate) =>
          (args.where.id && candidate.id === args.where.id) ||
          (args.where.email && candidate.email === args.where.email),
      );

      return user ? pick(user, args.select) : null;
    }),
  },
  project: {
    findFirst: jest.fn(async (args: any) => {
      const project = projects.find((candidate) => matches(candidate, args.where));
      return project ? pick(project, args.select) : null;
    }),
  },
  researchJob: {
    create: jest.fn(async (args: any) => {
      const job: FakeJob = {
        id: randomUUID(),
        projectId: args.data.projectId,
        status: args.data.status ?? ResearchJobStatus.PENDING,
        progress: args.data.progress ?? 0,
        searchQuery: args.data.searchQuery,
        resultLimit: args.data.resultLimit ?? null,
        foundCount: 0,
        validatedCount: 0,
        savedCount: 0,
        errors: null,
        startedAt: args.data.startedAt ?? new Date(),
        completedAt: null,
        createdAt: new Date(),
      };

      jobs.push(job);
      return pick(job, args.select);
    }),
    update: jest.fn(async (args: any) => {
      const job = jobs.find((candidate) => candidate.id === args.where.id);

      if (!job) {
        throw new Error('Job not found');
      }

      Object.assign(job, args.data);
      return pick(job, args.select);
    }),
    findMany: jest.fn(async (args: any) =>
      jobs
        .filter((job) => matches(job, args.where))
        .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())
        .slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? jobs.length))
        .map((job) => pick(job, args.select)),
    ),
    count: jest.fn(async (args: any) =>
      jobs.filter((job) => matches(job, args.where)).length,
    ),
  },
  source: {
    findFirst: jest.fn(async (args: any) => {
      const source = sources.find((candidate) => matches(candidate, args.where));
      return source ? pick(source, args.select) : null;
    }),
    findMany: jest.fn(async (args: any) =>
      sources
        .filter((source) => matches(source, args.where))
        .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())
        .slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? sources.length))
        .map((source) => pick(source, args.select)),
    ),
    count: jest.fn(async (args: any) =>
      sources.filter((source) => matches(source, args.where)).length,
    ),
    create: jest.fn(async (args: any) => {
      const now = new Date();
      const source: FakeSource = {
        id: randomUUID(),
        researchJobId: args.data.researchJobId,
        projectId: args.data.projectId,
        title: args.data.title,
        url: args.data.url,
        urlNormalized: args.data.urlNormalized,
        doi: args.data.doi,
        author: args.data.author,
        authors: args.data.authors,
        abstract: args.data.abstract,
        publisher: args.data.publisher,
        sourceName: args.data.sourceName,
        provider: args.data.provider,
        externalId: args.data.externalId,
        rawMetadata: args.data.rawMetadata,
        publishedAt: args.data.publishedAt,
        sourceType: args.data.sourceType,
        verificationStatus: args.data.verificationStatus,
        createdAt: now,
        updatedAt: now,
      };

      sources.push(source);
      return { ...source };
    }),
  },
  $transaction: jest.fn(async (argument: any) =>
    Array.isArray(argument) ? Promise.all(argument) : argument(prismaMock),
  ),
  $connect: jest.fn(async () => undefined),
  $disconnect: jest.fn(async () => undefined),
};

function insertUser(email = 'owner@example.com'): FakeUser {
  const now = new Date();
  const user: FakeUser = {
    id: randomUUID(),
    fullName: 'Research User',
    email,
    role: UserRole.USER,
    createdAt: now,
    updatedAt: now,
  };

  users.push(user);
  return user;
}

function insertProject(userId: string): FakeProject {
  const project: FakeProject = {
    id: randomUUID(),
    userId,
    title: 'Research project',
    createdAt: new Date(),
  };

  projects.push(project);
  return project;
}

function insertSource(
  projectId: string,
  overrides: Partial<FakeSource> = {},
): FakeSource {
  const now = new Date();
  const source: FakeSource = {
    id: randomUUID(),
    projectId,
    researchJobId: null,
    title: 'Existing source',
    url: 'https://example.com/existing',
    urlNormalized: 'example.com/existing',
    doi: null,
    author: null,
    authors: [],
    abstract: null,
    publisher: null,
    sourceName: null,
    provider: 'manual',
    externalId: null,
    rawMetadata: null,
    publishedAt: null,
    sourceType: SourceType.WEBSITE,
    verificationStatus: VerificationStatus.UNVERIFIED,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };

  sources.push(source);
  return source;
}

describe('Research (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let originalFetch: typeof fetch;

  beforeEach(async () => {
    users.length = 0;
    projects.length = 0;
    jobs.length = 0;
    sources.length = 0;
    jest.clearAllMocks();
    originalFetch = globalThis.fetch;

    globalThis.fetch = jest.fn(async (input: any) => {
      const url = String(input);

      if (url.includes('api.openalex.org')) {
        return jsonResponse({
          results: [
            {
              id: 'https://openalex.org/W111',
              doi: 'https://doi.org/10.1000/oa-paper',
              display_name: 'OpenAlex Paper',
              type: 'article',
              publication_date: '2024-05-01',
              authorships: [{ author: { display_name: 'Open Alex' } }],
              primary_location: {
                landing_page_url: 'https://example.com/oa-paper',
                source: { display_name: 'OpenAlex Journal' },
              },
              abstract_inverted_index: { openalex: [0], paper: [1] },
            },
          ],
        });
      }

      if (url.includes('api.crossref.org')) {
        return jsonResponse({
          message: {
            items: [
              {
                DOI: '10.1000/crossref-paper',
                URL: 'https://example.com/crossref-paper',
                title: ['Crossref Paper'],
                author: [{ given: 'Cross', family: 'Ref' }],
                publisher: 'Crossref Press',
                published: { 'date-parts': [[2023, 4, 12]] },
                type: 'journal-article',
              },
            ],
          },
        });
      }

      throw new Error('Unexpected external request');
    }) as any;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();

    app = moduleRef.createNestApplication();

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.init();
    jwtService = app.get(JwtService);
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;

    if (app) {
      await app.close();
    }
  });

  async function tokenFor(user: FakeUser): Promise<string> {
    return jwtService.signAsync({
      sub: user.id,
      role: user.role,
      type: 'access',
    });
  }

  it('requires authentication for the research endpoints', async () => {
    const projectId = randomUUID();

    await request(app.getHttpServer())
      .post(`/projects/${projectId}/research`)
      .send({ query: 'ai research' })
      .expect(401);
    await request(app.getHttpServer())
      .get(`/projects/${projectId}/research`)
      .expect(401);
    await request(app.getHttpServer())
      .get(`/projects/${projectId}/sources`)
      .expect(401);
  });

  it('starts research, collects real provider results, and records job status', async () => {
    const user = insertUser();
    const project = insertProject(user.id);
    const token = await tokenFor(user);

    const response = await request(app.getHttpServer())
      .post(`/projects/${project.id}/research`)
      .set('Authorization', `Bearer ${token}`)
      .send({ query: 'academic search', limit: 5 })
      .expect(201);

    expect(response.body.job.status).toBe(ResearchJobStatus.COMPLETED);
    expect(response.body.job.progress).toBe(100);
    expect(response.body.job.resultLimit).toBe(5);
    expect(response.body.job.foundCount).toBe(2);
    expect(response.body.job.validatedCount).toBe(2);
    expect(response.body.job.savedCount).toBe(2);
    expect(response.body.summary.saved).toBe(2);
    expect(response.body.summary.verified).toBe(0);
    expect(sources).toHaveLength(2);
    expect(sources.every((source) => source.provider !== 'manual')).toBe(true);
    expect(sources.every((source) => source.verificationStatus === VerificationStatus.UNVERIFIED)).toBe(true);
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  });

  it('lists research jobs for an owned project', async () => {
    const user = insertUser();
    const project = insertProject(user.id);
    const otherProject = insertProject(insertUser('other@example.com').id);
    const token = await tokenFor(user);

    jobs.push(
      {
        id: randomUUID(),
        projectId: project.id,
        status: ResearchJobStatus.COMPLETED,
        progress: 100,
        searchQuery: 'owned search',
        resultLimit: 10,
        foundCount: 1,
        validatedCount: 1,
        savedCount: 1,
        errors: null,
        startedAt: new Date(),
        completedAt: new Date(),
        createdAt: new Date(),
      },
      {
        id: randomUUID(),
        projectId: otherProject.id,
        status: ResearchJobStatus.COMPLETED,
        progress: 100,
        searchQuery: 'other search',
        resultLimit: 10,
        foundCount: 1,
        validatedCount: 1,
        savedCount: 1,
        errors: null,
        startedAt: new Date(),
        completedAt: new Date(),
        createdAt: new Date(),
      },
    );

    const response = await request(app.getHttpServer())
      .get(`/projects/${project.id}/research`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(response.body.jobs).toHaveLength(1);
    expect(response.body.jobs[0].searchQuery).toBe('owned search');
    expect(response.body.pagination.total).toBe(1);
  });

  it('paginates and filters saved sources', async () => {
    const user = insertUser();
    const project = insertProject(user.id);
    const token = await tokenFor(user);

    insertSource(project.id, {
      title: 'OpenAlex source',
      provider: 'openalex',
      sourceType: SourceType.SCIENTIFIC_PAPER,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    insertSource(project.id, {
      title: 'Crossref source',
      provider: 'crossref',
      sourceType: SourceType.SCIENTIFIC_PAPER,
      createdAt: new Date('2026-01-02T00:00:00.000Z'),
    });
    insertSource(project.id, {
      title: 'Website source',
      provider: 'manual',
      sourceType: SourceType.WEBSITE,
      createdAt: new Date('2026-01-03T00:00:00.000Z'),
    });

    const response = await request(app.getHttpServer())
      .get(`/projects/${project.id}/sources?page=1&limit=1&sourceType=SCIENTIFIC_PAPER`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(response.body.sources).toHaveLength(1);
    expect(response.body.sources[0].title).toBe('Crossref source');
    expect(response.body.pagination).toEqual({
      page: 1,
      limit: 1,
      total: 2,
      totalPages: 2,
    });
    expect(response.body.sources[0]).not.toHaveProperty('projectId');
    expect(response.body.sources[0]).not.toHaveProperty('urlNormalized');
  });

  it('returns detailed source metadata without internal fields', async () => {
    const user = insertUser();
    const project = insertProject(user.id);
    const token = await tokenFor(user);
    const source = insertSource(project.id, {
      title: 'Detailed source',
      doi: '10.1000/detail',
      abstract: 'Stored abstract',
      rawMetadata: { provider: 'openalex' },
    });

    const response = await request(app.getHttpServer())
      .get(`/projects/${project.id}/sources/${source.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(response.body.source.id).toBe(source.id);
    expect(response.body.source.abstract).toBe('Stored abstract');
    expect(response.body.source.rawMetadata).toEqual({ provider: 'openalex' });
    expect(response.body.source).not.toHaveProperty('projectId');
    expect(response.body.source).not.toHaveProperty('urlNormalized');
  });

  it('rejects access to research data for a project owned by another user', async () => {
    const owner = insertUser();
    const other = insertUser('other@example.com');
    const otherProject = insertProject(other.id);
    const token = await tokenFor(owner);
    const source = insertSource(otherProject.id);

    await request(app.getHttpServer())
      .post(`/projects/${otherProject.id}/research`)
      .set('Authorization', `Bearer ${token}`)
      .send({ query: 'forbidden search' })
      .expect(404);
    await request(app.getHttpServer())
      .get(`/projects/${otherProject.id}/research`)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
    await request(app.getHttpServer())
      .get(`/projects/${otherProject.id}/sources`)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
    await request(app.getHttpServer())
      .get(`/projects/${otherProject.id}/sources/${source.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);

    expect(jobs).toHaveLength(0);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('rejects invalid project IDs', async () => {
    const user = insertUser();
    const token = await tokenFor(user);

    await request(app.getHttpServer())
      .post('/projects/not-a-uuid/research')
      .set('Authorization', `Bearer ${token}`)
      .send({ query: 'invalid project' })
      .expect(400);
    await request(app.getHttpServer())
      .get('/projects/not-a-uuid/sources')
      .set('Authorization', `Bearer ${token}`)
      .expect(400);
  });

  it('preserves partial results when one provider fails', async () => {
    const user = insertUser();
    const project = insertProject(user.id);
    const token = await tokenFor(user);

    globalThis.fetch = jest.fn(async (input: any) => {
      const url = String(input);

      if (url.includes('api.openalex.org')) {
        return jsonResponse({
          results: [
            {
              id: 'https://openalex.org/W222',
              doi: '10.1000/partial',
              display_name: 'Partial Result',
              type: 'article',
              primary_location: {
                landing_page_url: 'https://example.com/partial',
              },
            },
          ],
        });
      }

      return jsonResponse({ message: 'unavailable' }, false, 503);
    }) as any;

    const response = await request(app.getHttpServer())
      .post(`/projects/${project.id}/research`)
      .set('Authorization', `Bearer ${token}`)
      .send({ query: 'partial failure' })
      .expect(201);

    expect(response.body.job.status).toBe(ResearchJobStatus.COMPLETED);
    expect(response.body.summary.saved).toBe(1);
    expect(response.body.summary.failedProviders).toEqual([
      { provider: 'crossref', message: 'Provider search failed' },
    ]);
    expect(sources).toHaveLength(1);
  });
});
