import { Module, Provider } from '@nestjs/common';
import { AiConfig, aiConfigProvider } from './ai.config';
import { AiService } from './ai.service';
import { AI_CONFIG, AI_PROVIDER } from './constants';
import { AiProvider } from './interfaces/ai-provider.interface';
import { GeminiProvider } from './providers/gemini.provider';

const aiProviderProvider: Provider<AiProvider> = {
  provide: AI_PROVIDER,
  inject: [AI_CONFIG],
  useFactory: (config: AiConfig): AiProvider => {
    if (config.provider !== 'gemini') {
      throw new Error(
        `Unsupported AI provider: ${config.provider}. Set AI_PROVIDER=gemini.`,
      );
    }

    return new GeminiProvider(config);
  },
};

@Module({
  providers: [aiConfigProvider, aiProviderProvider, AiService],
  exports: [AiService, AI_CONFIG, AI_PROVIDER],
})
export class AiModule {}
