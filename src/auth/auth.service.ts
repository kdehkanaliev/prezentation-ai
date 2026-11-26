import {
  ConflictException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { SafeUser, UserWithPassword } from '../users/users.types';
import { AUTH_CONFIG, AuthConfig } from './auth.config';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { RegisterDto } from './dto/register.dto';
import {
  AccessTokenPayload,
  LoginResponse,
  MessageResponse,
  RefreshResponse,
  RegisterResponse,
  RefreshTokenPayload,
} from './auth.types';

const INVALID_CREDENTIALS = 'Invalid email or password';
const INVALID_REFRESH_TOKEN = 'Invalid refresh token';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
  ) {}

  async register(dto: RegisterDto): Promise<RegisterResponse> {
    const email = this.normalizeEmail(dto.email);
    const existingUser = await this.usersService.findByEmailWithPassword(email);

    if (existingUser) {
      throw new ConflictException('Email is already registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, this.config.bcryptRounds);

    let user: SafeUser;

    try {
      user = await this.usersService.create({
        fullName: dto.fullName.trim(),
        email,
        passwordHash,
      });
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException('Email is already registered');
      }

      throw error;
    }

    const accessToken = await this.signAccessToken(user);

    return { user, accessToken };
  }

  async login(dto: LoginDto): Promise<LoginResponse> {
    const email = this.normalizeEmail(dto.email);
    const user = await this.usersService.findByEmailWithPassword(email);

    if (!user) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    const passwordMatches = await bcrypt.compare(dto.password, user.passwordHash);

    if (!passwordMatches) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    return this.createSession(this.toSafeUser(user));
  }

  async refresh(dto: RefreshDto): Promise<RefreshResponse> {
    const payload = await this.verifyRefreshToken(dto.refreshToken);
    const hashedToken = this.hashToken(dto.refreshToken);
    const session = await this.prisma.session.findUnique({
      where: { hashedToken },
    });

    if (
      !session ||
      session.id !== payload.sid ||
      session.userId !== payload.sub ||
      this.isExpired(session.expiresAt)
    ) {
      throw new UnauthorizedException(INVALID_REFRESH_TOKEN);
    }

    if (session.revokedAt) {
      await this.logoutAll(session.userId);
      throw new UnauthorizedException(INVALID_REFRESH_TOKEN);
    }

    const user = await this.usersService.findById(payload.sub);

    if (!user) {
      throw new UnauthorizedException(INVALID_REFRESH_TOKEN);
    }

    const newSessionId = randomUUID();
    const accessToken = await this.signAccessToken(user, newSessionId);
    const refreshToken = await this.signRefreshToken(user, newSessionId);
    const expiresAt = this.refreshExpirationDate();

    await this.prisma.$transaction(async (transaction) => {
      await transaction.session.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });

      await transaction.session.create({
        data: {
          id: newSessionId,
          userId: user.id,
          hashedToken: this.hashToken(refreshToken),
          expiresAt,
        },
      });
    });

    return { accessToken, refreshToken };
  }

  async logout(
    userId: string,
    sessionId?: string,
  ): Promise<MessageResponse> {
    if (sessionId) {
      await this.prisma.session.updateMany({
        where: { id: sessionId, userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    return { message: 'Logged out' };
  }

  async logoutAll(userId: string): Promise<MessageResponse> {
    await this.prisma.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    return { message: 'Logged out from all sessions' };
  }

  private async createSession(user: SafeUser): Promise<LoginResponse> {
    const sessionId = randomUUID();
    const accessToken = await this.signAccessToken(user, sessionId);
    const refreshToken = await this.signRefreshToken(user, sessionId);

    await this.prisma.session.create({
      data: {
        id: sessionId,
        userId: user.id,
        hashedToken: this.hashToken(refreshToken),
        expiresAt: this.refreshExpirationDate(),
      },
    });

    return { user, accessToken, refreshToken };
  }

  private async verifyRefreshToken(
    token: string,
  ): Promise<RefreshTokenPayload> {
    try {
      const payload = await this.jwtService.verifyAsync<RefreshTokenPayload>(
        token,
        { secret: this.config.refreshSecret },
      );

      if (
        !payload ||
        payload.type !== 'refresh' ||
        !payload.sub ||
        !payload.sid
      ) {
        throw new Error('Invalid refresh token payload');
      }

      return payload;
    } catch {
      throw new UnauthorizedException(INVALID_REFRESH_TOKEN);
    }
  }

  private signAccessToken(
    user: SafeUser,
    sessionId?: string,
  ): Promise<string> {
    const payload: AccessTokenPayload = {
      sub: user.id,
      role: user.role,
      type: 'access',
      ...(sessionId ? { sid: sessionId } : {}),
    };

    return this.jwtService.signAsync(payload);
  }

  private signRefreshToken(user: SafeUser, sessionId: string): Promise<string> {
    const payload: RefreshTokenPayload = {
      sub: user.id,
      role: user.role,
      type: 'refresh',
      sid: sessionId,
    };

    return this.jwtService.signAsync(payload, {
      secret: this.config.refreshSecret,
      expiresIn: this.config.refreshTtlSeconds,
    });
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private refreshExpirationDate(): Date {
    return new Date(Date.now() + this.config.refreshTtlSeconds * 1000);
  }

  private isExpired(date: Date): boolean {
    return new Date(date).getTime() <= Date.now();
  }

  private normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  private toSafeUser(user: UserWithPassword): SafeUser {
    const { passwordHash: _passwordHash, ...safeUser } = user;
    return safeUser;
  }

  private isUniqueConstraintError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: unknown }).code === 'P2002'
    );
  }
}
