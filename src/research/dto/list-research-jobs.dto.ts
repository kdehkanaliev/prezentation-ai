import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { RESEARCH_MAX_LIMIT } from '../research.constants';

export class ListResearchJobsDto {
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
}
