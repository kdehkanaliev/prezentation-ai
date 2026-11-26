import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CrossrefProvider } from './providers/crossref.provider';
import { OpenAlexProvider } from './providers/openalex.provider';
import { ResearchConfigModule } from './research-config.module';
import { ResearchController } from './research.controller';
import { RESEARCH_PROVIDERS } from './research.constants';
import { ResearchService } from './research.service';
import { ResearchProvider } from './interfaces/research-provider.interface';

@Module({
  imports: [PrismaModule, ResearchConfigModule],
  controllers: [ResearchController],
  providers: [
    OpenAlexProvider,
    CrossrefProvider,
    {
      provide: RESEARCH_PROVIDERS,
      inject: [OpenAlexProvider, CrossrefProvider],
      useFactory: (
        openAlex: OpenAlexProvider,
        crossref: CrossrefProvider,
      ): ResearchProvider[] => [openAlex, crossref],
    },
    ResearchService,
  ],
  exports: [ResearchService],
})
export class ResearchModule {}
