import { Module, Provider } from '@nestjs/common';
import { AiConfig, aiConfigProvider } from './ai.config';
import { AiService } from './ai.service';
import { AI_CONFIG, AI_PROVIDER } from './constants';
import { AiProvider } from './interfaces/ai-provider.interface';
import { OpenAiProvider } from './providers/openai.provider';

const aiProviderProvider: Provider<AiProvider> = {
  provide: AI_PROVIDER,
  inject: [AI_CONFIG],
  useFactory: (config: AiConfig): AiProvider => {
    if (config.provider !== 'openai') {
      throw new Error(`Unsupported AI provider: ${config.provider}`);
    }

    return new OpenAiProvider(config);
  },
};

@Module({
  providers: [aiConfigProvider, aiProviderProvider, AiService],
  exports: [AiService, AI_CONFIG, AI_PROVIDER],
})
export class AiModule {}
