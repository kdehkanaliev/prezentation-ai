import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  EVIDENCE_DEFAULT_CHUNK_SIZE,
  EVIDENCE_MAX_CHUNKS,
  EVIDENCE_MAX_PER_CHUNK,
} from '../evidence.constants';

export class StartEvidenceExtractionDto {
  @ApiPropertyOptional({
    description: 'Characters per content chunk.',
    minimum: 4000,
    maximum: 24000,
    default: EVIDENCE_DEFAULT_CHUNK_SIZE,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(4000)
  @Max(24000)
  chunkSize?: number = EVIDENCE_DEFAULT_CHUNK_SIZE;

  @ApiPropertyOptional({
    description: 'Maximum number of chunks to process.',
    minimum: 1,
    maximum: EVIDENCE_MAX_CHUNKS,
    default: EVIDENCE_MAX_CHUNKS,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(EVIDENCE_MAX_CHUNKS)
  maxChunks?: number = EVIDENCE_MAX_CHUNKS;

  @ApiPropertyOptional({
    description: 'Maximum number of evidence items saved per chunk.',
    minimum: 1,
    maximum: EVIDENCE_MAX_PER_CHUNK,
    default: EVIDENCE_MAX_PER_CHUNK,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(EVIDENCE_MAX_PER_CHUNK)
  maxEvidencePerChunk?: number = EVIDENCE_MAX_PER_CHUNK;
}
