import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  EVIDENCE_DEFAULT_VALIDATE_LIMIT,
  EVIDENCE_MAX_VALIDATE_LIMIT,
} from '../evidence.constants';

export class ValidateAllEvidenceDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(EVIDENCE_MAX_VALIDATE_LIMIT)
  limit?: number = EVIDENCE_DEFAULT_VALIDATE_LIMIT;
}
