import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  SourceType,
  VerificationStatus,
} from '../../generated/prisma/enums';
import { RESEARCH_MAX_LIMIT } from '../research.constants';

export class ListSourcesDto {
  @ApiProperty({ description: 'Page number.', minimum: 1, default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiProperty({
    description: 'Items per page.',
    minimum: 1,
    maximum: RESEARCH_MAX_LIMIT,
    default: 20,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(RESEARCH_MAX_LIMIT)
  limit: number = 20;

  @ApiPropertyOptional({ description: 'Filter by verification status.', enum: VerificationStatus })
  @IsOptional()
  @IsEnum(VerificationStatus)
  status?: VerificationStatus;

  @ApiPropertyOptional({ description: 'Filter by source type.', enum: SourceType })
  @IsOptional()
  @IsEnum(SourceType)
  sourceType?: SourceType;

  @ApiPropertyOptional({ description: 'Filter by provider, trimmed before validation.', maxLength: 50 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(50)
  provider?: string;
}
