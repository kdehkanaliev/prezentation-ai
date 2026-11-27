import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ProjectStatus, ProjectType } from '../../generated/prisma/enums';

function trim(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreateProjectDto {
  @ApiProperty({ description: 'Project title, trimmed before validation.', example: 'Climate Policy Presentation', minLength: 1, maxLength: 255 })
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(1, 255)
  title!: string;

  @ApiProperty({ description: 'Project topic, trimmed before validation.', example: 'Climate policy in Central Asia', maxLength: 10000 })
  @Transform(({ value }) => trim(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  topic!: string;

  @ApiProperty({ description: 'Subject area, trimmed before validation.', example: 'Political science', minLength: 1, maxLength: 255 })
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(1, 255)
  subject!: string;

  @ApiProperty({ description: 'Language code or name, trimmed before validation.', example: 'en', minLength: 1, maxLength: 35 })
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(1, 35)
  language!: string;

  @ApiProperty({ description: 'Type of academic work.', enum: ProjectType, example: ProjectType.PRESENTATION })
  @IsEnum(ProjectType)
  projectType!: ProjectType;

  @ApiPropertyOptional({ description: 'Initial project status; defaults to DRAFT.', enum: ProjectStatus, example: ProjectStatus.DRAFT })
  @IsOptional()
  @IsEnum(ProjectStatus)
  status?: ProjectStatus;
}
