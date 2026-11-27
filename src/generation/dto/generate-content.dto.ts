import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CitationStyle,
  ProjectType,
} from '../../generated/prisma/enums';

export class GenerateContentDto {
  @ApiProperty({ description: 'Topic used for outline and section generation.', example: 'Renewable energy policy', minLength: 3, maxLength: 255 })
  @IsString()
  @MinLength(3)
  @MaxLength(255)
  topic!: string;

  @ApiProperty({ description: 'Academic subject area.', example: 'Political science', minLength: 2, maxLength: 255 })
  @IsString()
  @MinLength(2)
  @MaxLength(255)
  subject!: string;

  @ApiProperty({ description: 'Language code or name.', example: 'en', minLength: 2, maxLength: 35 })
  @IsString()
  @MinLength(2)
  @MaxLength(35)
  language!: string;

  @ApiProperty({ description: 'Type of academic work.', enum: ProjectType, example: ProjectType.PRESENTATION })
  @IsEnum(ProjectType)
  projectType!: ProjectType;

  @ApiProperty({ description: 'Approximate total length in words.', minimum: 500, maximum: 10000, example: 1500 })
  @Type(() => Number)
  @IsInt()
  @Min(500)
  @Max(10000)
  desiredLength!: number;

  @ApiProperty({ description: 'Academic level of the audience.', example: 'undergraduate', minLength: 2, maxLength: 50 })
  @IsString()
  @MinLength(2)
  @MaxLength(50)
  academicLevel!: string;

  @ApiPropertyOptional({ description: 'Additional generation instructions.', maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  instructions?: string;

  @ApiPropertyOptional({ description: 'Citation style.', enum: CitationStyle, default: CitationStyle.APA })
  @IsOptional()
  @IsEnum(CitationStyle)
  citationStyle?: CitationStyle = CitationStyle.APA;

  @ApiPropertyOptional({ description: 'Maximum number of outline sections.', minimum: 3, maximum: 12, default: 6 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(3)
  @Max(12)
  maxSections?: number = 6;
}
