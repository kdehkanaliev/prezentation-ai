import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { PrismaModule } from '../prisma/prisma.module';
import { GenerationController } from './generation.controller';
import { GenerationService } from './generation.service';

@Module({
  imports: [PrismaModule, AiModule],
  controllers: [GenerationController],
  providers: [GenerationService],
})
export class GenerationModule {}
