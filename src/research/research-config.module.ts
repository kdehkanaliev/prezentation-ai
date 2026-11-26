import { Module } from '@nestjs/common';
import { researchConfigProvider } from './research.config';

@Module({
  providers: [researchConfigProvider],
  exports: [researchConfigProvider],
})
export class ResearchConfigModule {}
