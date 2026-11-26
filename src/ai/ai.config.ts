import { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AI_CONFIG } from './constants';

export interface AiModelsConfig {
  default: string;
  extraction: string;
  validation: string;
  outline: string;
  section: string;
}

export interface AiConfig {
  provider: string;
  apiKey?: string;
  models: AiModelsConfig;
  timeoutMs: number;
  maxRetries: number;
  inputCostPer1kTokens: number;
  outputCostPer1kTokens: number;
}

function readOptional(config: ConfigService, key: string): string | undefined {
  const value = config.get<string>(key)?.trim();
  return value ? value : undefined;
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

export const aiConfigProvider: Provider<AiConfig> = {
  provide: AI_CONFIG,
  inject: [ConfigService],
  useFactory: (config: ConfigService): AiConfig => ({
    provider: readOptional(config, 'AI_PROVIDER') ?? 'openai',
    apiKey: readOptional(config, 'OPENAI_API_KEY'),
    models: {
      default: readOptional(config, 'OPENAI_MODEL') ?? 'gpt-4.1-mini',
      extraction:
        readOptional(config, 'OPENAI_MODEL_EXTRACTION') ??
        readOptional(config, 'OPENAI_MODEL') ??
        'gpt-4.1-mini',
      validation:
        readOptional(config, 'OPENAI_MODEL_VALIDATION') ??
        readOptional(config, 'OPENAI_MODEL') ??
        'gpt-4.1-mini',
      outline:
        readOptional(config, 'OPENAI_MODEL_OUTLINE') ??
        readOptional(config, 'OPENAI_MODEL') ??
        'gpt-4.1-mini',
      section:
        readOptional(config, 'OPENAI_MODEL_SECTION') ??
        readOptional(config, 'OPENAI_MODEL') ??
        'gpt-4.1-mini',
    },
    timeoutMs: readNumber(config, 'AI_TIMEOUT_MS', 30000, 1000, 120000),
    maxRetries: Math.floor(readNumber(config, 'AI_MAX_RETRIES', 2, 0, 5)),
    inputCostPer1kTokens: readNumber(
      config,
      'AI_INPUT_COST_PER_1K_TOKENS',
      0.0004,
      0,
      100,
    ),
    outputCostPer1kTokens: readNumber(
      config,
      'AI_OUTPUT_COST_PER_1K_TOKENS',
      0.0016,
      0,
      100,
    ),
  }),
};
