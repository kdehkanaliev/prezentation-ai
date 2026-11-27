import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { GoogleGenAI } from '@google/genai';
import { AiConfig } from '../ai.config';
import { AI_CONFIG } from '../constants';
import {
  AiProvider,
  StructuredAiRequest,
  StructuredAiResponse,
} from '../interfaces/ai-provider.interface';

const AI_UNAVAILABLE_MESSAGE = 'AI service unavailable';
const DEFAULT_MAX_OUTPUT_TOKENS = 4096;

const SUPPORTED_SCHEMA_KEYS = new Set([
  '$id',
  '$defs',
  '$ref',
  '$anchor',
  'type',
  'format',
  'title',
  'description',
  'enum',
  'items',
  'prefixItems',
  'minItems',
  'maxItems',
  'minimum',
  'maximum',
  'anyOf',
  'oneOf',
  'properties',
  'additionalProperties',
  'required',
]);

function toGeminiJsonSchema(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => toGeminiJsonSchema(item));
  }

  if (!value || typeof value !== 'object') {
    return value;
  }

  const schema: Record<string, unknown> = {};

  for (const [key, child] of Object.entries(value)) {
    if (
      (key === 'properties' || key === '$defs') &&
      child &&
      typeof child === 'object' &&
      !Array.isArray(child)
    ) {
      schema[key] = Object.fromEntries(
        Object.entries(child).map(([name, definition]) => [
          name,
          toGeminiJsonSchema(definition),
        ]),
      );
    } else if (SUPPORTED_SCHEMA_KEYS.has(key)) {
      schema[key] = toGeminiJsonSchema(child);
    }
  }

  return schema;
}

@Injectable()
export class GeminiProvider implements AiProvider {
  readonly name = 'gemini';

  private readonly logger = new Logger(GeminiProvider.name);
  private readonly client: GoogleGenAI;

  constructor(@Inject(AI_CONFIG) private readonly config: AiConfig) {
    if (!config.apiKey?.trim()) {
      throw new Error('GEMINI_API_KEY is not configured');
    }

    this.client = new GoogleGenAI({ apiKey: config.apiKey });
  }

  async generateStructured<T>(
    request: StructuredAiRequest,
  ): Promise<StructuredAiResponse<T>> {
    const model = request.model ?? this.config.models.default;

    try {
      const response = await this.client.interactions.create(
        {
          model,
          input: request.userPrompt,
          system_instruction: request.systemPrompt,
          generation_config: {
            temperature: request.temperature ?? 0,
            max_output_tokens: request.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: toGeminiJsonSchema(request.jsonSchema),
          },
        },
        {
          timeout_ms: this.config.timeoutMs,
          retries:
            this.config.maxRetries === 0
              ? { strategy: 'none' }
              : {
                  strategy: 'attempt-count-backoff',
                  maxRetries: this.config.maxRetries,
                  retryConnectionErrors: true,
                },
          retry_codes: ['408', '429', '500', '502', '503', '504'],
        },
      );

      const content = response.output_text;

      if (!content || typeof content !== 'string') {
        throw new Error('Empty AI response');
      }

      const parsed: unknown = JSON.parse(content);

      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Malformed AI response');
      }

      return {
        data: parsed as T,
        usage: {
          inputTokens: response.usage?.total_input_tokens ?? 0,
          outputTokens: response.usage?.total_output_tokens ?? 0,
        },
        provider: this.name,
        model,
      };
    } catch (error) {
      this.logger.warn(`Gemini request failed: ${this.describeError(error)}`);
      throw new ServiceUnavailableException(AI_UNAVAILABLE_MESSAGE);
    }
  }

  private describeError(error: unknown): string {
    if (!(error instanceof Error)) {
      return 'unknown error';
    }

    const status = (error as { status?: unknown }).status;

    if (typeof status === 'number') {
      return `status ${status}`;
    }

    if (error.name === 'AbortError' || /timeout|timed out/i.test(error.message)) {
      return 'timeout';
    }

    if (/rate limit|429/i.test(error.message)) {
      return 'rate limit';
    }

    return error.name;
  }
}
