import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { ProjectStatus, ProjectType } from '../../generated/prisma/enums';

function trim(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class UpdateProjectDto {
  @ApiPropertyOptional({ description: 'New project title, trimmed before validation.', minLength: 1, maxLength: 255 })
  @IsOptional()
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(1, 255)
  title?: string;

  @ApiPropertyOptional({ description: 'New project topic, trimmed before validation.', maxLength: 10000 })
  @IsOptional()
  @Transform(({ value }) => trim(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  topic?: string;

  @ApiPropertyOptional({ description: 'New subject area, trimmed before validation.', minLength: 1, maxLength: 255 })
  @IsOptional()
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(1, 255)
  subject?: string;

  @ApiPropertyOptional({ description: 'New language code or name, trimmed before validation.', minLength: 1, maxLength: 35 })
  @IsOptional()
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(1, 35)
  language?: string;

  @ApiPropertyOptional({ description: 'New project type.', enum: ProjectType })
  @IsOptional()
  @IsEnum(ProjectType)
  projectType?: ProjectType;

  @ApiPropertyOptional({ description: 'New project status.', enum: ProjectStatus })
  @IsOptional()
  @IsEnum(ProjectStatus)
  status?: ProjectStatus;
}
