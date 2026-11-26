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

export class CreateProjectDto {
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(1, 255)
  title!: string;

  @Transform(({ value }) => trim(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  topic!: string;

  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(1, 255)
  subject!: string;

  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(1, 35)
  language!: string;

  @IsEnum(ProjectType)
  projectType!: ProjectType;

  @IsOptional()
  @IsEnum(ProjectStatus)
  status?: ProjectStatus;
}
