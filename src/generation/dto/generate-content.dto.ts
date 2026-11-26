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
import {
  CitationStyle,
  ProjectType,
} from '../../generated/prisma/enums';

export class GenerateContentDto {
  @IsString()
  @MinLength(3)
  @MaxLength(255)
  topic!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(255)
  subject!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(35)
  language!: string;

  @IsEnum(ProjectType)
  projectType!: ProjectType;

  @Type(() => Number)
  @IsInt()
  @Min(500)
  @Max(10000)
  desiredLength!: number;

  @IsString()
  @MinLength(2)
  @MaxLength(50)
  academicLevel!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  instructions?: string;

  @IsOptional()
  @IsEnum(CitationStyle)
  citationStyle?: CitationStyle = CitationStyle.APA;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(3)
  @Max(12)
  maxSections?: number = 6;
}
