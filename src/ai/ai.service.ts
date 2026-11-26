import { Inject, Injectable } from '@nestjs/common';
import { AI_PROVIDER } from './constants';
import {
  AiProvider,
  StructuredAiRequest,
  StructuredAiResponse,
} from './interfaces/ai-provider.interface';

@Injectable()
export class AiService {
  constructor(@Inject(AI_PROVIDER) private readonly provider: AiProvider) {}

  get providerName(): string {
    return this.provider.name;
  }

  generateStructured<T>(
    request: StructuredAiRequest,
  ): Promise<StructuredAiResponse<T>> {
    return this.provider.generateStructured<T>(request);
  }
}
