import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';
import { ProjectStatus, ProjectType } from '../../generated/prisma/enums';

function trim(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class UpdateProjectDto {
  @IsOptional()
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(1, 255)
  title?: string;

  @IsOptional()
  @Transform(({ value }) => trim(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  topic?: string;

  @IsOptional()
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(1, 255)
  subject?: string;

  @IsOptional()
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(1, 35)
  language?: string;

  @IsOptional()
  @IsEnum(ProjectType)
  projectType?: ProjectType;

  @IsOptional()
  @IsEnum(ProjectStatus)
  status?: ProjectStatus;
}
