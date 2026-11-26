import { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CONTENT_CONFIG } from './constants';

export interface ContentConfig {
  unpaywallApiUrl: string;
  unpaywallEmail?: string;
  timeoutMs: number;
  maxBytes: number;
  minContentChars: number;
  userAgent: string;
}

function readNumber(
  config: ConfigService,
  key: string,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  const raw = config.get<string>(key);
  const value = raw === undefined || raw.trim() === '' ? fallback : Number(raw);

  if (!Number.isFinite(value) || value < minimum || value > maximum) {
    return fallback;
  }

  return value;
}

export const contentConfigProvider: Provider<ContentConfig> = {
  provide: CONTENT_CONFIG,
  inject: [ConfigService],
  useFactory: (config: ConfigService): ContentConfig => {
    const apiUrl = config.get<string>('UNPAYWALL_API_URL')?.trim();
    const email = config.get<string>('UNPAYWALL_EMAIL')?.trim();

    return {
      unpaywallApiUrl: (apiUrl || 'https://api.unpaywall.org/v2').replace(
        /\/+$/,
        '',
      ),
      unpaywallEmail: email || undefined,
      timeoutMs: readNumber(config, 'CONTENT_TIMEOUT_MS', 15000, 1000, 60000),
      maxBytes: readNumber(
        config,
        'CONTENT_MAX_BYTES',
        15 * 1024 * 1024,
        1024,
        100 * 1024 * 1024,
      ),
      minContentChars: readNumber(
        config,
        'CONTENT_MIN_CHARS',
        200,
        1,
        10000,
      ),
      userAgent:
        config.get<string>('CONTENT_USER_AGENT')?.trim() ||
        'AIAcademicStudio/1.0 (academic research; contact: admin@example.com)',
    };
  },
};
