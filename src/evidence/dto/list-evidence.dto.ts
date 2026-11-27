import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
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
  @ApiProperty({ description: 'Page number.', minimum: 1, default: EVIDENCE_DEFAULT_PAGE })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = EVIDENCE_DEFAULT_PAGE;

  @ApiProperty({
    description: 'Items per page.',
    minimum: 1,
    maximum: EVIDENCE_MAX_LIMIT,
    default: EVIDENCE_DEFAULT_LIMIT,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(EVIDENCE_MAX_LIMIT)
  limit: number = EVIDENCE_DEFAULT_LIMIT;

  @ApiPropertyOptional({ description: 'Filter by validation status.', enum: EvidenceValidationStatus })
  @IsOptional()
  @IsEnum(EvidenceValidationStatus)
  status?: EvidenceValidationStatus;

  @ApiPropertyOptional({ description: 'Filter by verification status.', enum: VerificationStatus })
  @IsOptional()
  @IsEnum(VerificationStatus)
  verificationStatus?: VerificationStatus;
}
