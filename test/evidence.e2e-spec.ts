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
import { AI_PROVIDER } from '../src/ai/constants';
import {
  CitationStyle,
  ProjectType,
  SourceContentStatus,
  SourceType,
  UserRole,
  VerificationStatus,
} from '../src/generated/prisma/enums';
import { PrismaService } from '../src/prisma/prisma.service';

const CONTENT =
  'Results section. Evidence excerpt: Active learning improves retention in STEM courses. Discussion follows.';
const EXCERPT = 'Active learning improves retention in STEM courses.';

interface FakeUser {
  id: string;
  email: string;
  role: UserRole;
}

interface FakeProject {
  id: string;
  userId: string;
  title: string;
}

interface FakeSource {
  id: string;
  projectId: string;
  title: string;
  url: string;
  verificationStatus: VerificationStatus;
  createdAt: Date;
  updatedAt: Date;
}

interface FakeEvidence {
  id: string;
  sourceId: string;
  claim: string;
  extractedText: string;
  extractedTextHash: string | null;
  pageNumber: number | null;
  sectionTitle: string | null;
  evidenceType: string | null;
  confidence: number | null;
  chunkIndex: number | null;
  promptVersion: string | null;
  metadata: unknown;
  verificationStatus: VerificationStatus;
  validationStatus: string;
  validationExplanation: string | null;
  validationMetadata: unknown;
  validatedAt: Date | null;
  createdAt: Date;
  source: FakeSource;
}

const users: FakeUser[] = [];
const projects: FakeProject[] = [];
const sources: FakeSource[] = [];
const sourceContents: any[] = [];
const extractionJobs: any[] = [];
const evidence: FakeEvidence[] = [];
const aiGenerations: any[] = [];
const outlines: any[] = [];
const sections: any[] = [];
const citations: any[] = [];

function pick<T extends object>(record: T, select?: Record<string, any>): any {
  if (!select) {
    return { ...record };
  }

  const result: Record<string, unknown> = {};

  for (const [key, include] of Object.entries(select)) {
    if (!include || !(key in record)) {
      continue;
    }

    if (typeof include === 'object' && include.select) {
      result[key] = pick((record as any)[key], include.select);
    } else {
      result[key] = (record as any)[key];
    }
  }

  return result;
}

function matches(record: any, where: any): boolean {
  return Object.entries(where ?? {}).every(([key, value]) => {
    if (key === 'OR' && Array.isArray(value)) {
      return value.some((condition) => matches(record, condition));
    }

    if (value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date)) {
      return record[key] ? matches(record[key], value) : false;
    }

    return record[key] === value;
  });
}

function hash(value: string): string {
  return `hash:${value.toLowerCase().replace(/\s+/g, ' ').trim()}`;
}

function jsonResponse(body: unknown) {
  return body;
}

const prismaMock: any = {
  user: {
    findUnique: jest.fn(async (args: any) => {
      const user = users.find(
        (candidate) =>
          candidate.id === args.where.id || candidate.email === args.where.email,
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
  source: {
    findFirst: jest.fn(async (args: any) => {
      const source = sources.find((candidate) => matches(candidate, args.where));
      return source ? pick(source, args.select) : null;
    }),
    findUnique: jest.fn(async (args: any) => {
      const source = sources.find((candidate) => candidate.id === args.where.id);
      return source ? pick(source, args.select) : null;
    }),
    findMany: jest.fn(async (args: any) =>
      sources.filter((candidate) => matches(candidate, args.where)),
    ),
    update: jest.fn(async (args: any) => {
      const source = sources.find((candidate) => candidate.id === args.where.id)!;
      Object.assign(source, args.data, { updatedAt: new Date() });
      return pick(source, args.select);
    }),
  },
  sourceContent: {
    findUnique: jest.fn(async (args: any) =>
      sourceContents.find((candidate) => candidate.sourceId === args.where.sourceId) ?? null,
    ),
    upsert: jest.fn(async (args: any) => {
      const existing = sourceContents.find(
        (candidate) => candidate.sourceId === args.where.sourceId,
      );

      if (existing) {
        Object.assign(existing, args.update);
        return existing;
      }

      const record = { id: randomUUID(), ...args.create };
      sourceContents.push(record);
      return record;
    }),
  },
  extractionJob: {
    findFirst: jest.fn(async (args: any) => {
      const job = extractionJobs
        .filter((candidate) => matches(candidate, args.where))
        .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())[0];
      return job ? pick(job, args.select) : null;
    }),
    create: jest.fn(async (args: any) => {
      const job = {
        id: randomUUID(),
        evidenceCount: 0,
        errorMessage: null,
        completedAt: null,
        createdAt: new Date(),
        ...args.data,
      };
      extractionJobs.push(job);
      return pick(job, args.select);
    }),
    update: jest.fn(async (args: any) => {
      const job = extractionJobs.find((candidate) => candidate.id === args.where.id)!;
      Object.assign(job, args.data);
      return pick(job, args.select);
    }),
  },
  evidence: {
    findFirst: jest.fn(async (args: any) => {
      const item = evidence.find((candidate) => matches(candidate, args.where));
      return item ? pick(item, args.select) : null;
    }),
    findMany: jest.fn(async (args: any) =>
      evidence
        .filter((candidate) => matches(candidate, args.where))
        .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())
        .slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? evidence.length))
        .map((item) => pick(item, args.select)),
    ),
    count: jest.fn(async (args: any) =>
      evidence.filter((candidate) => matches(candidate, args.where)).length,
    ),
    create: jest.fn(async (args: any) => {
      const source = sources.find((candidate) => candidate.id === args.data.sourceId)!;
      const item: FakeEvidence = {
        id: randomUUID(),
        extractedTextHash: null,
        pageNumber: null,
        sectionTitle: null,
        evidenceType: null,
        confidence: null,
        chunkIndex: null,
        promptVersion: null,
        metadata: null,
        verificationStatus: VerificationStatus.UNVERIFIED,
        validationStatus: 'PENDING',
        validationExplanation: null,
        validationMetadata: null,
        validatedAt: null,
        createdAt: new Date(),
        source,
        ...args.data,
      };
      evidence.push(item);
      return pick(item, args.select);
    }),
    update: jest.fn(async (args: any) => {
      const item = evidence.find((candidate) => candidate.id === args.where.id)!;
      Object.assign(item, args.data);
      return pick(item, args.select);
    }),
  },
  aiGeneration: {
    create: jest.fn(async (args: any) => {
      const record = { id: randomUUID(), createdAt: new Date(), ...args.data };
      aiGenerations.push(record);
      return record;
    }),
  },
  outline: {
    findFirst: jest.fn(async (args: any) => {
      const outline = outlines
        .filter((candidate) => matches(candidate, args.where))
        .sort((left, right) => right.version - left.version)[0];
      return outline ? pick(outline, args.select) : null;
    }),
    create: jest.fn(async (args: any) => {
      const outline = { id: randomUUID(), createdAt: new Date(), ...args.data };
      outlines.push(outline);
      return pick(outline, args.select);
    }),
  },
  section: {
    create: jest.fn(async (args: any) => {
      const section = { id: randomUUID(), createdAt: new Date(), ...args.data };
      sections.push(section);
      return pick(section, args.select);
    }),
  },
  citation: {
    create: jest.fn(async (args: any) => {
      const citation = { id: randomUUID(), createdAt: new Date(), ...args.data };
      citations.push(citation);
      return citation;
    }),
    findMany: jest.fn(async (args: any) =>
      citations.filter((candidate) => matches(candidate, args.where)),
    ),
  },
  $transaction: jest.fn(async (argument: any) =>
    Array.isArray(argument) ? Promise.all(argument) : argument(prismaMock),
  ),
  $connect: jest.fn(async () => undefined),
  $disconnect: jest.fn(async () => undefined),
};

function insertUser(email = 'owner@example.com'): FakeUser {
  const user = { id: randomUUID(), email, role: UserRole.USER };
  users.push(user);
  return user;
}

function insertProject(userId: string): FakeProject {
  const project = {
    id: randomUUID(),
    userId,
    title: 'Academic project',
  };
  projects.push(project);
  return project;
}

function insertSource(projectId: string): FakeSource {
  const now = new Date();
  const source: FakeSource = {
    id: randomUUID(),
    projectId,
    title: 'Learning Study',
    url: 'https://example.com/learning-study',
    verificationStatus: VerificationStatus.UNVERIFIED,
    createdAt: now,
    updatedAt: now,
  };
  sources.push(source);
  sourceContents.push({
    id: randomUUID(),
    sourceId: source.id,
    retrievalStatus: SourceContentStatus.FULL_TEXT,
    contentType: SourceContentStatus.FULL_TEXT,
    content: CONTENT,
    pages: [{ pageNumber: 1, text: CONTENT }],
    contentUrl: 'https://example.com/full-text',
    license: null,
    provider: 'openalex',
    errorMessage: null,
    fetchedAt: now,
  });
  return source;
}

describe('Evidence and generation (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  beforeEach(async () => {
    users.length = 0;
    projects.length = 0;
    sources.length = 0;
    sourceContents.length = 0;
    extractionJobs.length = 0;
    evidence.length = 0;
    aiGenerations.length = 0;
    outlines.length = 0;
    sections.length = 0;
    citations.length = 0;
    jest.clearAllMocks();

    const fakeAiProvider = {
      name: 'openai',
      generateStructured: jest.fn(async ({ schemaName }: any) => {
        const usage = { inputTokens: 10, outputTokens: 5 };

        if (schemaName === 'evidence_extraction') {
          return jsonResponse({
            data: {
              evidence: [
                {
                  claim: 'Active learning improves retention.',
                  extractedText: EXCERPT,
                  pageNumber: 1,
                  sectionTitle: 'Results section',
                  evidenceType: 'FINDING',
                  confidence: 0.9,
                  language: 'en',
                },
              ],
            },
            usage,
            provider: 'openai',
            model: 'test-model',
          });
        }

        if (schemaName === 'evidence_validation') {
          return jsonResponse({
            data: {
              assessment: 'SUPPORTED',
              explanation: 'The excerpt directly supports the claim.',
              confidence: 0.95,
            },
            usage,
            provider: 'openai',
            model: 'test-model',
          });
        }

        if (schemaName === 'academic_outline') {
          return jsonResponse({
            data: {
              sections: [
                {
                  title: 'Introduction',
                  level: 1,
                  position: 0,
                  summary: 'Introduce the topic.',
                },
                {
                  title: 'Findings',
                  level: 1,
                  position: 1,
                  summary: 'Discuss the available evidence.',
                },
              ],
              insufficientEvidence: false,
              note: null,
            },
            usage,
            provider: 'openai',
            model: 'test-model',
          });
        }

        if (schemaName === 'academic_section') {
          return jsonResponse({
            data: {
              content: 'Active learning improves retention in STEM courses.',
              citations: evidence.length
                ? [
                    {
                      evidenceId: evidence[0].id,
                      sourceId: evidence[0].sourceId,
                      quotedText: EXCERPT,
                      claim: 'Active learning improves retention.',
                    },
                  ]
                : [],
              warnings: [],
            },
            usage,
            provider: 'openai',
            model: 'test-model',
          });
        }

        throw new Error('Unexpected AI task');
      }),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .overrideProvider(AI_PROVIDER)
      .useValue(fakeAiProvider)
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

  it('requires authentication for all evidence and generation endpoints', async () => {
    const projectId = randomUUID();
    const sourceId = randomUUID();
    const evidenceId = randomUUID();

    await request(app.getHttpServer())
      .post(`/projects/${projectId}/sources/${sourceId}/evidence/extract`)
      .send({})
      .expect(401);
    await request(app.getHttpServer())
      .get(`/projects/${projectId}/sources/${sourceId}/evidence`)
      .expect(401);
    await request(app.getHttpServer())
      .get(`/projects/${projectId}/evidence/${evidenceId}`)
      .expect(401);
    await request(app.getHttpServer())
      .post(`/projects/${projectId}/evidence/${evidenceId}/validate`)
      .expect(401);
    await request(app.getHttpServer())
      .post(`/projects/${projectId}/evidence/validate-all`)
      .send({})
      .expect(401);
    await request(app.getHttpServer())
      .post(`/projects/${projectId}/generate`)
      .send({})
      .expect(401);
  });

  it('extracts, lists, validates, and generates cited content', async () => {
    const user = insertUser();
    const project = insertProject(user.id);
    const source = insertSource(project.id);
    const token = await tokenFor(user);

    const extraction = await request(app.getHttpServer())
      .post(`/projects/${project.id}/sources/${source.id}/evidence/extract`)
      .set('Authorization', `Bearer ${token}`)
      .send({ maxChunks: 1 })
      .expect(201);

    expect(extraction.body.job.status).toBe('COMPLETED');
    expect(extraction.body.summary.evidenceSaved).toBe(1);
    expect(source.verificationStatus).toBe(VerificationStatus.UNVERIFIED);
    expect(evidence).toHaveLength(1);

    const list = await request(app.getHttpServer())
      .get(`/projects/${project.id}/sources/${source.id}/evidence`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(list.body.evidence).toHaveLength(1);
    expect(list.body.evidence[0].extractedText).toBe(EXCERPT);

    const validation = await request(app.getHttpServer())
      .post(`/projects/${project.id}/evidence/${evidence[0].id}/validate`)
      .set('Authorization', `Bearer ${token}`)
      .expect(201);
    expect(validation.body.validation.status).toBe('SUPPORTED');
    expect(validation.body.evidence.verificationStatus).toBe(VerificationStatus.VERIFIED);
    expect(source.verificationStatus).toBe(VerificationStatus.UNVERIFIED);

    const generation = await request(app.getHttpServer())
      .post(`/projects/${project.id}/generate`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        topic: 'Active learning in STEM',
        subject: 'Education',
        language: 'en',
        projectType: ProjectType.RESEARCH_PAPER,
        desiredLength: 1500,
        academicLevel: ' undergraduate ',
        citationStyle: CitationStyle.APA,
      })
      .expect(201);

    expect(generation.body.outline.version).toBe(1);
    expect(generation.body.sections).toHaveLength(2);
    expect(generation.body.summary.citationsCreated).toBe(2);
    expect(citations).toHaveLength(2);
    expect(citations[0]).toEqual(
      expect.objectContaining({
        sourceId: source.id,
        evidenceId: evidence[0].id,
        quotedText: EXCERPT,
      }),
    );
    expect(aiGenerations.length).toBeGreaterThanOrEqual(4);
  });

  it('validates all pending evidence for a project', async () => {
    const user = insertUser();
    const project = insertProject(user.id);
    const source = insertSource(project.id);
    const token = await tokenFor(user);

    evidence.push({
      id: randomUUID(),
      sourceId: source.id,
      claim: 'Active learning improves retention.',
      extractedText: EXCERPT,
      extractedTextHash: hash(EXCERPT),
      pageNumber: 1,
      sectionTitle: 'Results section',
      evidenceType: 'FINDING',
      confidence: 0.9,
      chunkIndex: 0,
      promptVersion: 'test',
      metadata: null,
      verificationStatus: VerificationStatus.UNVERIFIED,
      validationStatus: 'PENDING',
      validationExplanation: null,
      validationMetadata: null,
      validatedAt: null,
      createdAt: new Date(),
      source,
    });

    const response = await request(app.getHttpServer())
      .post(`/projects/${project.id}/evidence/validate-all`)
      .set('Authorization', `Bearer ${token}`)
      .send({})
      .expect(201);

    expect(response.body.summary.SUPPORTED).toBe(1);
    expect(response.body.results).toHaveLength(1);
  });

  it('rejects cross-user access and invalid UUIDs', async () => {
    const owner = insertUser();
    const other = insertUser('other@example.com');
    const project = insertProject(owner.id);
    const source = insertSource(project.id);
    const token = await tokenFor(other);

    await request(app.getHttpServer())
      .post(`/projects/${project.id}/sources/${source.id}/evidence/extract`)
      .set('Authorization', `Bearer ${token}`)
      .send({})
      .expect(404);
    await request(app.getHttpServer())
      .get(`/projects/${project.id}/sources/${source.id}/evidence`)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
    await request(app.getHttpServer())
      .post(`/projects/${project.id}/generate`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        topic: 'Forbidden topic',
        subject: 'Education',
        language: 'en',
        projectType: ProjectType.RESEARCH_PAPER,
        desiredLength: 1500,
        academicLevel: 'undergraduate',
      })
      .expect(404);

    const ownerToken = await tokenFor(owner);
    await request(app.getHttpServer())
      .get('/projects/not-a-uuid/sources/not-a-uuid/evidence')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(400);
    await request(app.getHttpServer())
      .post('/projects/not-a-uuid/generate')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({})
      .expect(400);
  });

  it('rejects invalid extraction and generation settings with DTO validation', async () => {
    const user = insertUser();
    const project = insertProject(user.id);
    const source = insertSource(project.id);
    const token = await tokenFor(user);

    await request(app.getHttpServer())
      .post(`/projects/${project.id}/sources/${source.id}/evidence/extract`)
      .set('Authorization', `Bearer ${token}`)
      .send({ chunkSize: 10 })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/projects/${project.id}/generate`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        topic: 'Short',
        subject: 'Education',
        language: 'en',
        projectType: 'INVALID_TYPE',
        desiredLength: 1500,
        academicLevel: 'undergraduate',
      })
      .expect(400);
  });
});
