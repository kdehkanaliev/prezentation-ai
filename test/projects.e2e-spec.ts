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
  UserRole,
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
  topic: string;
  subject: string;
  language: string;
  projectType: ProjectType;
  status: ProjectStatus;
  createdAt: Date;
  updatedAt: Date;
  hasAcademicRecords: boolean;
}

const users: FakeUser[] = [];
const projects: FakeProject[] = [];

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

function matchesProject(
  project: FakeProject,
  where: Record<string, unknown> = {},
): boolean {
  return Object.entries(where).every(
    ([key, value]) => (project as any)[key] === value,
  );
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
    create: jest.fn(async (args: any) => {
      const now = new Date();
      const project: FakeProject = {
        id: randomUUID(),
        userId: args.data.userId,
        title: args.data.title,
        topic: args.data.topic,
        subject: args.data.subject,
        language: args.data.language,
        projectType: args.data.projectType,
        status: args.data.status ?? ProjectStatus.DRAFT,
        createdAt: now,
        updatedAt: now,
        hasAcademicRecords: false,
      };

      projects.push(project);
      return pick(project, args.select);
    }),
    findMany: jest.fn(async (args: any) => {
      const skip = args.skip ?? 0;
      const take = args.take ?? projects.length;

      return projects
        .filter((project) => matchesProject(project, args.where))
        .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())
        .slice(skip, skip + take)
        .map((project) => pick(project, args.select));
    }),
    count: jest.fn(async (args: any) =>
      projects.filter((project) => matchesProject(project, args.where)).length,
    ),
    findFirst: jest.fn(async (args: any) => {
      const project = projects.find((candidate) =>
        matchesProject(candidate, args.where),
      );

      return project ? pick(project, args.select) : null;
    }),
    updateMany: jest.fn(async (args: any) => {
      let count = 0;

      for (const project of projects) {
        if (!matchesProject(project, args.where)) {
          continue;
        }

        for (const [key, value] of Object.entries(args.data ?? {})) {
          if (value !== undefined) {
            (project as any)[key] = value;
          }
        }

        project.updatedAt = new Date();
        count += 1;
      }

      return { count };
    }),
    deleteMany: jest.fn(async (args: any) => {
      const remaining: FakeProject[] = [];
      let count = 0;

      for (const project of projects) {
        if (!matchesProject(project, args.where)) {
          remaining.push(project);
          continue;
        }

        if (project.hasAcademicRecords) {
          throw { code: 'P2003' };
        }

        count += 1;
      }

      projects.length = 0;
      projects.push(...remaining);
      return { count };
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
    fullName: 'Project Owner',
    email,
    role: UserRole.USER,
    createdAt: now,
    updatedAt: now,
  };

  users.push(user);
  return user;
}

function insertProject(
  userId: string,
  overrides: Partial<FakeProject> = {},
): FakeProject {
  const now = new Date();
  const project: FakeProject = {
    id: randomUUID(),
    userId,
    title: 'Base project',
    topic: 'Base topic',
    subject: 'Base subject',
    language: 'en',
    projectType: ProjectType.INDEPENDENT_WORK,
    status: ProjectStatus.DRAFT,
    createdAt: now,
    updatedAt: now,
    hasAcademicRecords: false,
    ...overrides,
  };

  projects.push(project);
  return project;
}

describe('Projects (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  beforeEach(async () => {
    users.length = 0;
    projects.length = 0;
    jest.clearAllMocks();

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

  it('requires JWT authentication on every projects endpoint', async () => {
    const id = randomUUID();

    await request(app.getHttpServer()).get('/projects').expect(401);
    await request(app.getHttpServer()).get(`/projects/${id}`).expect(401);
    await request(app.getHttpServer()).post('/projects').send({}).expect(401);
    await request(app.getHttpServer()).patch(`/projects/${id}`).send({}).expect(401);
    await request(app.getHttpServer()).delete(`/projects/${id}`).expect(401);
  });

  it('creates a project with the authenticated user id and omits internal fields', async () => {
    const user = insertUser();
    const token = await tokenFor(user);

    const response = await request(app.getHttpServer())
      .post('/projects')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Quarterly strategy',
        topic: 'Market expansion research',
        subject: 'Business',
        language: 'en',
        projectType: ProjectType.PRESENTATION,
      })
      .expect(201);

    expect(response.body.project).toEqual(
      expect.objectContaining({
        title: 'Quarterly strategy',
        status: ProjectStatus.DRAFT,
      }),
    );
    expect(response.body.project).not.toHaveProperty('userId');
    expect(projects).toHaveLength(1);
    expect(projects[0].userId).toBe(user.id);
  });

  it('rejects a client-supplied userId in the create body', async () => {
    const user = insertUser();
    const token = await tokenFor(user);

    await request(app.getHttpServer())
      .post('/projects')
      .set('Authorization', `Bearer ${token}`)
      .send({
        userId: 'attacker-user-id',
        title: 'Quarterly strategy',
        topic: 'Market expansion research',
        subject: 'Business',
        language: 'en',
        projectType: ProjectType.PRESENTATION,
      })
      .expect(400);

    expect(projects).toHaveLength(0);
  });

  it('lists only owned projects with pagination and filters', async () => {
    const owner = insertUser();
    const other = insertUser('other@example.com');
    const token = await tokenFor(owner);

    insertProject(owner.id, {
      title: 'Slide deck',
      status: ProjectStatus.DRAFT,
      projectType: ProjectType.PRESENTATION,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    insertProject(owner.id, {
      title: 'Research paper',
      status: ProjectStatus.IN_PROGRESS,
      projectType: ProjectType.RESEARCH_PAPER,
      createdAt: new Date('2026-01-02T00:00:00.000Z'),
    });
    insertProject(other.id, {
      title: 'Other user project',
      status: ProjectStatus.IN_PROGRESS,
      projectType: ProjectType.RESEARCH_PAPER,
      createdAt: new Date('2026-01-03T00:00:00.000Z'),
    });

    const filtered = await request(app.getHttpServer())
      .get('/projects?page=1&limit=1&status=IN_PROGRESS&projectType=RESEARCH_PAPER')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(filtered.body.projects.map((project: any) => project.title)).toEqual([
      'Research paper',
    ]);
    expect(filtered.body.pagination).toEqual({
      page: 1,
      limit: 1,
      total: 1,
      totalPages: 1,
    });

    const all = await request(app.getHttpServer())
      .get('/projects')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(all.body.projects.map((project: any) => project.title).sort()).toEqual([
      'Research paper',
      'Slide deck',
    ]);
    expect(all.body.pagination.total).toBe(2);
    expect(
      all.body.projects.every((project: any) => !('userId' in project)),
    ).toBe(true);
  });

  it('returns an owned project without internal database fields', async () => {
    const owner = insertUser();
    const token = await tokenFor(owner);
    const project = insertProject(owner.id, { title: 'My project' });

    const response = await request(app.getHttpServer())
      .get(`/projects/${project.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(response.body.project.id).toBe(project.id);
    expect(response.body.project).not.toHaveProperty('userId');
  });

  it('returns not found for read, update, and delete attempts on another user project', async () => {
    const owner = insertUser();
    const other = insertUser('other@example.com');
    const token = await tokenFor(owner);
    const project = insertProject(other.id, { title: 'Secret project' });

    const read = await request(app.getHttpServer())
      .get(`/projects/${project.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
    const update = await request(app.getHttpServer())
      .patch(`/projects/${project.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Hacked' })
      .expect(404);
    const remove = await request(app.getHttpServer())
      .delete(`/projects/${project.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);

    expect(read.body.message).toBe('Project not found');
    expect(update.body.message).toBe('Project not found');
    expect(remove.body.message).toBe('Project not found');
    expect(projects.find((candidate) => candidate.id === project.id)?.title).toBe(
      'Secret project',
    );
  });

  it('updates an owned project and validates update payloads', async () => {
    const owner = insertUser();
    const token = await tokenFor(owner);
    const project = insertProject(owner.id, { title: 'Old title' });

    const updated = await request(app.getHttpServer())
      .patch(`/projects/${project.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'New title', status: ProjectStatus.COMPLETED })
      .expect(200);

    expect(updated.body.project.title).toBe('New title');
    expect(updated.body.project.status).toBe(ProjectStatus.COMPLETED);
    expect(projects.find((candidate) => candidate.id === project.id)?.title).toBe(
      'New title',
    );

    await request(app.getHttpServer())
      .patch(`/projects/${project.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({})
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/projects/${project.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'UNKNOWN' })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/projects/${project.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ userId: 'attacker-user-id' })
      .expect(400);
  });

  it('deletes an owned project and protects projects with academic records', async () => {
    const owner = insertUser();
    const token = await tokenFor(owner);
    const deletable = insertProject(owner.id, { title: 'Deletable' });
    const protectedProject = insertProject(owner.id, {
      title: 'Protected',
      hasAcademicRecords: true,
    });

    const response = await request(app.getHttpServer())
      .delete(`/projects/${deletable.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(response.body.message).toBe('Project deleted');
    expect(projects.some((project) => project.id === deletable.id)).toBe(false);

    const conflict = await request(app.getHttpServer())
      .delete(`/projects/${protectedProject.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(409);

    expect(conflict.body.message).toBe(
      'Project cannot be deleted while its academic records exist',
    );
    expect(projects.some((project) => project.id === protectedProject.id)).toBe(
      true,
    );
  });

  it('validates pagination parameters', async () => {
    const owner = insertUser();
    const token = await tokenFor(owner);

    await request(app.getHttpServer())
      .get('/projects?page=0')
      .set('Authorization', `Bearer ${token}`)
      .expect(400);

    await request(app.getHttpServer())
      .get('/projects?limit=101')
      .set('Authorization', `Bearer ${token}`)
      .expect(400);
  });
});
