import { UserRole } from '../generated/prisma/enums';

export interface SafeUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserWithPassword extends SafeUser {
  passwordHash: string;
}

export const SAFE_USER_SELECT = {
  id: true,
  fullName: true,
  email: true,
  role: true,
  createdAt: true,
  updatedAt: true,
} as const;
