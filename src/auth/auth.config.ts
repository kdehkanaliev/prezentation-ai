import { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export const AUTH_CONFIG = Symbol('AUTH_CONFIG');

export interface AuthConfig {
  accessSecret: string;
  refreshSecret: string;
  accessTtlSeconds: number;
  refreshTtlSeconds: number;
  bcryptRounds: number;
}

function requireSecret(config: ConfigService, key: string): string {
  const value = config.get<string>(key);

  if (!value || value.length < 32) {
    throw new Error(`${key} must be set to at least 32 characters`);
  }

  return value;
}

function requirePositiveInt(
  config: ConfigService,
  key: string,
  fallback: number,
): number {
  const rawValue = config.get<string>(key);
  const value = rawValue === undefined ? fallback : Number(rawValue);

  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${key} must be a positive integer`);
  }

  return value;
}

export const authConfigProvider: Provider<AuthConfig> = {
  provide: AUTH_CONFIG,
  inject: [ConfigService],
  useFactory: (config: ConfigService): AuthConfig => {
    const bcryptRounds = requirePositiveInt(config, 'BCRYPT_ROUNDS', 12);
    const minimumRounds = config.get<string>('NODE_ENV') === 'test' ? 4 : 10;

    if (bcryptRounds < minimumRounds || bcryptRounds > 15) {
      throw new Error('BCRYPT_ROUNDS is outside the allowed range');
    }

    return {
      accessSecret: requireSecret(config, 'JWT_ACCESS_SECRET'),
      refreshSecret: requireSecret(config, 'JWT_REFRESH_SECRET'),
      accessTtlSeconds: requirePositiveInt(
        config,
        'JWT_ACCESS_EXPIRATION',
        900,
      ),
      refreshTtlSeconds: requirePositiveInt(
        config,
        'JWT_REFRESH_EXPIRATION',
        604800,
      ),
      bcryptRounds,
    };
  },
};
