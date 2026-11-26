export interface StructuredAiRequest {
  systemPrompt: string;
  userPrompt: string;
  schemaName: string;
  jsonSchema: Record<string, unknown>;
  model?: string;
  temperature?: number;
  maxOutputTokens?: number;
}

export interface AiTokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface StructuredAiResponse<T> {
  data: T;
  usage: AiTokenUsage;
  provider: string;
  model: string;
}

export interface AiProvider {
  readonly name: string;
  generateStructured<T>(request: StructuredAiRequest): Promise<StructuredAiResponse<T>>;
}
