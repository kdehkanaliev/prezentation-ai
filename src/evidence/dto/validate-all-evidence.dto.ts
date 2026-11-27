import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  EVIDENCE_DEFAULT_VALIDATE_LIMIT,
  EVIDENCE_MAX_VALIDATE_LIMIT,
} from '../evidence.constants';

export class ValidateAllEvidenceDto {
  @ApiPropertyOptional({
    description: 'Maximum number of pending evidence items to validate.',
    minimum: 1,
    maximum: EVIDENCE_MAX_VALIDATE_LIMIT,
    default: EVIDENCE_DEFAULT_VALIDATE_LIMIT,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(EVIDENCE_MAX_VALIDATE_LIMIT)
  limit?: number = EVIDENCE_DEFAULT_VALIDATE_LIMIT;
}
