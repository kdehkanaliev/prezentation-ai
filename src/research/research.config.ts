import { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  RESEARCH_CONFIG,
  RESEARCH_DEFAULT_LIMIT,
  RESEARCH_MAX_LIMIT,
  RESEARCH_TIMEOUT_MS,
} from './research.constants';

export interface ResearchConfig {
  openAlexBaseUrl: string;
  openAlexApiKey?: string;
  openAlexMailto?: string;
  crossrefBaseUrl: string;
  crossrefMailto?: string;
  timeoutMs: number;
  defaultLimit: number;
  maxLimit: number;
}

function readUrl(
  config: ConfigService,
  key: string,
  fallback: string,
): string {
  const value = config.get<string>(key)?.trim();

  return (value || fallback).replace(/\/+$/, '');
}

function readOptional(config: ConfigService, key: string): string | undefined {
  const value = config.get<string>(key)?.trim();

  return value ? value : undefined;
}

function readInt(
  config: ConfigService,
  key: string,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  const raw = config.get<string>(key);
  const value = raw === undefined || raw.trim() === '' ? fallback : Number(raw);

  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    return fallback;
  }

  return value;
}

export const researchConfigProvider: Provider<ResearchConfig> = {
  provide: RESEARCH_CONFIG,
  inject: [ConfigService],
  useFactory: (config: ConfigService): ResearchConfig => ({
    openAlexBaseUrl: readUrl(
      config,
      'OPENALEX_API_URL',
      'https://api.openalex.org',
    ),
    openAlexApiKey: readOptional(config, 'OPENALEX_API_KEY'),
    openAlexMailto: readOptional(config, 'OPENALEX_MAILTO'),
    crossrefBaseUrl: readUrl(
      config,
      'CROSSREF_API_URL',
      'https://api.crossref.org',
    ),
    crossrefMailto: readOptional(config, 'CROSSREF_MAILTO'),
    timeoutMs: readInt(
      config,
      'RESEARCH_TIMEOUT_MS',
      RESEARCH_TIMEOUT_MS,
      500,
      60000,
    ),
    defaultLimit: readInt(
      config,
      'RESEARCH_DEFAULT_LIMIT',
      RESEARCH_DEFAULT_LIMIT,
      1,
      RESEARCH_MAX_LIMIT,
    ),
    maxLimit: readInt(
      config,
      'RESEARCH_MAX_LIMIT',
      RESEARCH_MAX_LIMIT,
      1,
      RESEARCH_MAX_LIMIT,
    ),
  }),
};
