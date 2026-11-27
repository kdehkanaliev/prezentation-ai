import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { RESEARCH_MAX_LIMIT } from '../research.constants';

export class StartResearchDto {
  @ApiProperty({
    description: 'Search query, trimmed before validation.',
    example: 'renewable energy policy',
    minLength: 3,
    maxLength: 500,
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  query!: string;

  @ApiPropertyOptional({
    description: 'Maximum number of sources to request; the server default is used when omitted.',
    minimum: 1,
    maximum: RESEARCH_MAX_LIMIT,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(RESEARCH_MAX_LIMIT)
  limit?: number;
}
