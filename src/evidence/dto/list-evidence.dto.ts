import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  EvidenceValidationStatus,
  VerificationStatus,
} from '../../generated/prisma/enums';
import {
  EVIDENCE_DEFAULT_LIMIT,
  EVIDENCE_DEFAULT_PAGE,
  EVIDENCE_MAX_LIMIT,
} from '../evidence.constants';

export class ListEvidenceDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = EVIDENCE_DEFAULT_PAGE;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(EVIDENCE_MAX_LIMIT)
  limit: number = EVIDENCE_DEFAULT_LIMIT;

  @IsOptional()
  @IsEnum(EvidenceValidationStatus)
  status?: EvidenceValidationStatus;

  @IsOptional()
  @IsEnum(VerificationStatus)
  verificationStatus?: VerificationStatus;
}
