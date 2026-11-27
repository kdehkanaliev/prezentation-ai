import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { AiConfig, DEFAULT_GEMINI_MODEL } from '../src/ai/ai.config';
import { GeminiProvider } from '../src/ai/providers/gemini.provider';

function config(overrides: Partial<AiConfig> = {}): AiConfig {
  return {
    provider: 'gemini',
    apiKey: 'test-gemini-key',
    models: {
      default: DEFAULT_GEMINI_MODEL,
      extraction: DEFAULT_GEMINI_MODEL,
      validation: DEFAULT_GEMINI_MODEL,
      outline: DEFAULT_GEMINI_MODEL,
      section: DEFAULT_GEMINI_MODEL,
    },
    timeoutMs: 15000,
    maxRetries: 2,
    inputCostPer1kTokens: 0,
    outputCostPer1kTokens: 0,
    ...overrides,
  };
}

function interactionResponse(text: string, usage = { total_input_tokens: 120, total_output_tokens: 40 }) {
  return { output_text: text, usage };
}

type InteractionCreateMock = jest.Mock<(...args: any[]) => Promise<any>>;

describe('GeminiProvider (unit)', () => {
  let create: InteractionCreateMock;
  let warn: jest.SpiedFunction<typeof Logger.prototype.warn>;

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  function provider(configOverrides: Partial<AiConfig> = {}): {
    instance: GeminiProvider;
    create: InteractionCreateMock;
  } {
    const instance = new GeminiProvider(config(configOverrides));
    create = jest.fn<(...args: any[]) => Promise<any>>();
    (instance as any).client.interactions.create = create;
    return { instance, create };
  }

  it('generates structured JSON with the official SDK and maps token usage', async () => {
    create = jest.fn<(...args: any[]) => Promise<any>>(async () =>
      interactionResponse(JSON.stringify({ answer: 'Supported.', flagged: null })),
    );
    const instance = new GeminiProvider(config());
    (instance as any).client.interactions.create = create;

    const result = await instance.generateStructured<{
      answer: string;
      flagged: string | null;
    }>({
      systemPrompt: 'Be rigorous.',
      userPrompt: 'Assess this evidence.',
      schemaName: 'evidence_validation',
      jsonSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['answer', 'flagged'],
        properties: {
          answer: { type: 'string', minLength: 1 },
          flagged: { type: ['string', 'null'] },
        },
      },
      temperature: 0.1,
      maxOutputTokens: 512,
      model: 'gemini-3.5-flash-lite',
    });

    expect(result).toEqual({
      data: { answer: 'Supported.', flagged: null },
      usage: { inputTokens: 120, outputTokens: 40 },
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
    });
    expect(create).toHaveBeenCalledTimes(1);

    const [params, options] = create.mock.calls[0];
    expect(params).toEqual(
      expect.objectContaining({
        model: 'gemini-3.5-flash-lite',
        input: 'Assess this evidence.',
        system_instruction: 'Be rigorous.',
        generation_config: { temperature: 0.1, max_output_tokens: 512 },
        response_format: expect.objectContaining({
          type: 'text',
          mime_type: 'application/json',
        }),
      }),
    );
    expect(params.response_format.schema).toEqual({
      type: 'object',
      additionalProperties: false,
      required: ['answer', 'flagged'],
      properties: {
        answer: { type: 'string' },
        flagged: { type: ['string', 'null'] },
      },
    });
    expect(options).toEqual(
      expect.objectContaining({
        timeout_ms: 15000,
        retries: expect.objectContaining({
          strategy: 'attempt-count-backoff',
          maxRetries: 2,
        }),
        retry_codes: ['408', '429', '500', '502', '503', '504'],
      }),
    );
  });

  it('uses the configured default model when no per-request model is given', async () => {
    const { instance, create } = provider({
      models: {
        default: 'gemini-4-hydrogen',
        extraction: 'gemini-4-hydrogen',
        validation: 'gemini-4-hydrogen',
        outline: 'gemini-4-hydrogen',
        section: 'gemini-4-hydrogen',
      },
      maxRetries: 0,
    });
    create.mockResolvedValue(interactionResponse('{"ok":true}'));

    const result = await instance.generateStructured({
      systemPrompt: 'system',
      userPrompt: 'user',
      schemaName: 'test',
      jsonSchema: { type: 'object', properties: { ok: { type: 'boolean' } } },
    });

    expect(result.model).toBe('gemini-4-hydrogen');
    expect(create.mock.calls[0][0].model).toBe('gemini-4-hydrogen');
    expect(create.mock.calls[0][1].retries).toEqual({ strategy: 'none' });
  });

  it('throws a clear configuration error when the API key is missing', () => {
    expect(() => new GeminiProvider(config({ apiKey: undefined }))).toThrow(
      'GEMINI_API_KEY is not configured',
    );
    expect(() => new GeminiProvider(config({ apiKey: '   ' }))).toThrow(
      'GEMINI_API_KEY is not configured',
    );
  });

  it('throws a generic service error with safe diagnostics on API failure', async () => {
    const { instance, create } = provider();
    create.mockRejectedValue(Object.assign(new Error('quota exceeded for key'), { status: 429 }));

    await expect(
      instance.generateStructured({
        systemPrompt: 'system',
        userPrompt: 'user',
        schemaName: 'test',
        jsonSchema: { type: 'object' },
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    expect(warn).toHaveBeenCalledWith('Gemini request failed: status 429');
  });

  it('throws a generic service error on invalid JSON', async () => {
    const { instance, create } = provider();
    create.mockResolvedValue(interactionResponse('not valid json'));

    await expect(
      instance.generateStructured({
        systemPrompt: 'system',
        userPrompt: 'user',
        schemaName: 'test',
        jsonSchema: { type: 'object' },
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    expect(warn).toHaveBeenCalledWith('Gemini request failed: SyntaxError');
  });

  it('throws a generic service error on an empty response', async () => {
    const { instance, create } = provider();
    create.mockResolvedValue(interactionResponse(''));

    await expect(
      instance.generateStructured({
        systemPrompt: 'system',
        userPrompt: 'user',
        schemaName: 'test',
        jsonSchema: { type: 'object' },
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    expect(warn).toHaveBeenCalledWith('Gemini request failed: Error');
  });
});
