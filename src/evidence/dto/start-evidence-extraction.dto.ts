import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  EVIDENCE_DEFAULT_CHUNK_SIZE,
  EVIDENCE_MAX_CHUNKS,
  EVIDENCE_MAX_PER_CHUNK,
} from '../evidence.constants';

export class StartEvidenceExtractionDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(4000)
  @Max(24000)
  chunkSize?: number = EVIDENCE_DEFAULT_CHUNK_SIZE;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(EVIDENCE_MAX_CHUNKS)
  maxChunks?: number = EVIDENCE_MAX_CHUNKS;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(EVIDENCE_MAX_PER_CHUNK)
  maxEvidencePerChunk?: number = EVIDENCE_MAX_PER_CHUNK;
}
