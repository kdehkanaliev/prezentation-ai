import { SafeUser } from '../users/users.types';
import { UserRole } from '../generated/prisma/enums';

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  type: 'access';
  sid?: string;
}

export interface RefreshTokenPayload {
  sub: string;
  role: UserRole;
  type: 'refresh';
  sid: string;
}

export interface AuthenticatedUser extends SafeUser {
  sid?: string;
}

export interface RegisterResponse {
  user: SafeUser;
  accessToken: string;
}

export interface LoginResponse {
  user: SafeUser;
  accessToken: string;
  refreshToken: string;
}

export interface RefreshResponse {
  accessToken: string;
  refreshToken: string;
}

export interface MessageResponse {
  message: string;
}
