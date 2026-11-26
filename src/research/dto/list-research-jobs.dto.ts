import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import { RESEARCH_MAX_LIMIT } from '../research.constants';

export class ListResearchJobsDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(RESEARCH_MAX_LIMIT)
  limit: number = 20;
}
