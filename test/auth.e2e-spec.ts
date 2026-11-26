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
import * as bcrypt from 'bcrypt';
import { createHash, randomUUID } from 'crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { UserRole } from '../src/generated/prisma/enums';
import { PrismaService } from '../src/prisma/prisma.service';

interface FakeUser {
  id: string;
  fullName: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  createdAt: Date;
  updatedAt: Date;
}

interface FakeSession {
  id: string;
  userId: string;
  hashedToken: string;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const users: FakeUser[] = [];
const sessions: FakeSession[] = [];

function pickRecord<T extends object>(record: T, select?: Record<string, unknown>) {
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

const prismaMock: any = {
  user: {
    findUnique: jest.fn(async (args: any) => {
      const user = users.find(
        (candidate) =>
          (args.where.id && candidate.id === args.where.id) ||
          (args.where.email && candidate.email === args.where.email),
      );

      return user ? pickRecord(user, args.select) : null;
    }),
    create: jest.fn(async (args: any) => {
      const now = new Date();
      const user: FakeUser = {
        id: randomUUID(),
        fullName: args.data.fullName,
        email: args.data.email,
        passwordHash: args.data.passwordHash,
        role: UserRole.USER,
        createdAt: now,
        updatedAt: now,
      };

      users.push(user);
      return pickRecord(user, args.select);
    }),
  },
  session: {
    findUnique: jest.fn(async (args: any) => {
      const session = sessions.find(
        (candidate) =>
          (args.where.id && candidate.id === args.where.id) ||
          (args.where.hashedToken &&
            candidate.hashedToken === args.where.hashedToken),
      );

      return session ? { ...session } : null;
    }),
    create: jest.fn(async (args: any) => {
      const now = new Date();
      const session: FakeSession = {
        id: args.data.id ?? randomUUID(),
        userId: args.data.userId,
        hashedToken: args.data.hashedToken,
        expiresAt: args.data.expiresAt,
        revokedAt: null,
        createdAt: now,
        updatedAt: now,
      };

      sessions.push(session);
      return { ...session };
    }),
    update: jest.fn(async (args: any) => {
      const session = sessions.find((candidate) => candidate.id === args.where.id);

      if (!session) {
        throw new Error('Session not found');
      }

      Object.assign(session, args.data, { updatedAt: new Date() });
      return { ...session };
    }),
    updateMany: jest.fn(async (args: any) => {
      let count = 0;

      for (const session of sessions) {
        const matchesId = !args.where.id || session.id === args.where.id;
        const matchesUser = !args.where.userId || session.userId === args.where.userId;
        const matchesRevoked =
          args.where.revokedAt === undefined ||
          (args.where.revokedAt === null && session.revokedAt === null);

        if (matchesId && matchesUser && matchesRevoked) {
          Object.assign(session, args.data, { updatedAt: new Date() });
          count += 1;
        }
      }

      return { count };
    }),
  },
  $transaction: jest.fn(async (callback: any): Promise<unknown> => callback(prismaMock)),
  $connect: jest.fn(async () => undefined),
  $disconnect: jest.fn(async () => undefined),
};

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

async function insertUser(
  email = 'student@example.com',
  password = 'StrongPass1!',
): Promise<FakeUser> {
  const now = new Date();
  const user: FakeUser = {
    id: randomUUID(),
    fullName: 'Test Student',
    email,
    passwordHash: await bcrypt.hash(password, 4),
    role: UserRole.USER,
    createdAt: now,
    updatedAt: now,
  };

  users.push(user);
  return user;
}

describe('Authentication (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  beforeEach(async () => {
    users.length = 0;
    sessions.length = 0;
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

  async function login(email = 'student@example.com', password = 'StrongPass1!') {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password })
      .expect(200);

    return response.body;
  }

  it('registers a user with normalized email and hashed password', async () => {
    const response = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        fullName: 'Ada Lovelace',
        email: '  ADA@Example.COM ',
        password: 'StrongPass1!',
      })
      .expect(201);

    expect(response.body.user.email).toBe('ada@example.com');
    expect(response.body.user).not.toHaveProperty('passwordHash');
    expect(response.body.accessToken).toEqual(expect.any(String));
    expect(users).toHaveLength(1);
    expect(users[0].passwordHash).not.toBe('StrongPass1!');
    expect(await bcrypt.compare('StrongPass1!', users[0].passwordHash)).toBe(true);
  });

  it('rejects duplicate email registration', async () => {
    await insertUser('taken@example.com');

    const response = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        fullName: 'Another Student',
        email: 'TAKEN@example.com',
        password: 'StrongPass1!',
      })
      .expect(409);

    expect(response.body.message).toBe('Email is already registered');
    expect(users).toHaveLength(1);
  });

  it('logs in with valid credentials and stores only a hashed refresh token', async () => {
    await insertUser();

    const response = await login('STUDENT@example.com');

    expect(response.user.email).toBe('student@example.com');
    expect(response.user).not.toHaveProperty('passwordHash');
    expect(response.accessToken).toEqual(expect.any(String));
    expect(response.refreshToken).toEqual(expect.any(String));
    expect(sessions).toHaveLength(1);
    expect(sessions[0].hashedToken).toBe(hashToken(response.refreshToken));
    expect(sessions[0].hashedToken).not.toBe(response.refreshToken);
    expect(sessions[0].revokedAt).toBeNull();
  });

  it('rejects an incorrect password with a generic message', async () => {
    await insertUser();

    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'student@example.com', password: 'WrongPass1!' })
      .expect(401);

    expect(response.body.message).toBe('Invalid email or password');
    expect(sessions).toHaveLength(0);
  });

  it('rejects an expired access token on a protected endpoint', async () => {
    const user = await insertUser();
    const expiredToken = await jwtService.signAsync(
      { sub: user.id, role: user.role, type: 'access' },
      { expiresIn: -10 },
    );

    await request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', `Bearer ${expiredToken}`)
      .expect(401);
  });

  it('rotates refresh tokens and revokes the previous session', async () => {
    await insertUser();
    const loginResponse = await login();
    const oldSession = sessions[0];

    const response = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: loginResponse.refreshToken })
      .expect(200);

    expect(response.body.refreshToken).not.toBe(loginResponse.refreshToken);
    expect(response.body.accessToken).toEqual(expect.any(String));
    expect(sessions).toHaveLength(2);
    expect(sessions[0].revokedAt).not.toBeNull();
    expect(sessions[1].hashedToken).toBe(hashToken(response.body.refreshToken));
    expect(sessions[1].revokedAt).toBeNull();
    expect(oldSession.revokedAt).not.toBeNull();
  });

  it('revokes all sessions when a revoked refresh token is reused', async () => {
    await insertUser();
    const loginResponse = await login();

    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: loginResponse.refreshToken })
      .expect(200);

    const response = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: loginResponse.refreshToken })
      .expect(401);

    expect(response.body.message).toBe('Invalid refresh token');
    expect(sessions).toHaveLength(2);
    expect(sessions.every((session) => session.revokedAt !== null)).toBe(true);
  });

  it('logs out the current session', async () => {
    await insertUser();
    const loginResponse = await login();
    const payload = jwtService.decode(loginResponse.accessToken) as {
      sid: string;
    };

    const response = await request(app.getHttpServer())
      .post('/auth/logout')
      .set('Authorization', `Bearer ${loginResponse.accessToken}`)
      .expect(200);

    expect(response.body.message).toBe('Logged out');
    expect(sessions.find((session) => session.id === payload.sid)?.revokedAt).not.toBeNull();
  });

  it('logs out all user sessions', async () => {
    await insertUser();
    const firstLogin = await login();
    await login();

    expect(sessions).toHaveLength(2);

    const response = await request(app.getHttpServer())
      .post('/auth/logout-all')
      .set('Authorization', `Bearer ${firstLogin.accessToken}`)
      .expect(200);

    expect(response.body.message).toBe('Logged out from all sessions');
    expect(sessions.every((session) => session.revokedAt !== null)).toBe(true);
  });

  it('protects the user profile endpoint and returns only the authenticated user', async () => {
    const user = await insertUser();

    await request(app.getHttpServer()).get('/users/me').expect(401);

    const loginResponse = await login();
    const response = await request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', `Bearer ${loginResponse.accessToken}`)
      .expect(200);

    expect(response.body.id).toBe(user.id);
    expect(response.body.email).toBe('student@example.com');
    expect(response.body).not.toHaveProperty('passwordHash');
    expect(response.body).not.toHaveProperty('sid');
  });
});
