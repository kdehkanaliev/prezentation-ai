import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import OpenAI from 'openai';
import { AiConfig } from '../ai.config';
import { AI_CONFIG } from '../constants';
import {
  AiProvider,
  StructuredAiRequest,
  StructuredAiResponse,
} from '../interfaces/ai-provider.interface';

const AI_UNAVAILABLE_MESSAGE = 'AI service unavailable';

@Injectable()
export class OpenAiProvider implements AiProvider {
  readonly name = 'openai';

  private readonly client: OpenAI;
  private readonly config: AiConfig;

  constructor(@Inject(AI_CONFIG) config: AiConfig) {
    if (!config.apiKey) {
      throw new Error('OPENAI_API_KEY is not configured');
    }

    this.config = config;
    this.client = new OpenAI({
      apiKey: config.apiKey,
      timeout: config.timeoutMs,
      maxRetries: config.maxRetries,
    });
  }

  async generateStructured<T>(
    request: StructuredAiRequest,
  ): Promise<StructuredAiResponse<T>> {
    const model = request.model ?? this.config.models.default;

    try {
      const response = await this.client.chat.completions.create({
        model,
        temperature: request.temperature ?? 0,
        max_completion_tokens: request.maxOutputTokens ?? 4096,
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: request.schemaName,
            strict: true,
            schema: request.jsonSchema as Record<string, unknown>,
          },
        },
        messages: [
          { role: 'system', content: request.systemPrompt },
          { role: 'user', content: request.userPrompt },
        ],
      } as any);

      const content = response.choices[0]?.message?.content;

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
          inputTokens: response.usage?.prompt_tokens ?? 0,
          outputTokens: response.usage?.completion_tokens ?? 0,
        },
        provider: this.name,
        model,
      };
    } catch {
      throw new ServiceUnavailableException(AI_UNAVAILABLE_MESSAGE);
    }
  }
}
