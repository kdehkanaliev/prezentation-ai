import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { ContentModule } from '../content/content.module';
import { PrismaModule } from '../prisma/prisma.module';
import { EvidenceAccessService } from './evidence-access.service';
import { EvidenceController } from './evidence.controller';
import { EvidenceExtractionService } from './evidence-extraction.service';
import { EvidenceQueryService } from './evidence-query.service';
import { EvidenceValidationService } from './evidence-validation.service';

@Module({
  imports: [PrismaModule, AiModule, ContentModule],
  controllers: [EvidenceController],
  providers: [
    EvidenceAccessService,
    EvidenceExtractionService,
    EvidenceQueryService,
    EvidenceValidationService,
  ],
  exports: [EvidenceAccessService, EvidenceQueryService],
})
export class EvidenceModule {}
