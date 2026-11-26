import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ListResearchJobsDto } from './dto/list-research-jobs.dto';
import { ListSourcesDto } from './dto/list-sources.dto';
import { StartResearchDto } from './dto/start-research.dto';
import { ResearchService } from './research.service';
import {
  ResearchJobsResponse,
  ResearchStartResponse,
  SourceResponse,
  SourcesResponse,
} from './types/research.types';

@Controller('projects/:projectId')
@UseGuards(JwtAuthGuard)
export class ResearchController {
  constructor(private readonly researchService: ResearchService) {}

  @Post('research')
  @HttpCode(HttpStatus.CREATED)
  start(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Body() dto: StartResearchDto,
  ): Promise<ResearchStartResponse> {
    return this.researchService.start(user.id, projectId, dto);
  }

  @Get('research')
  findJobs(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Query() dto: ListResearchJobsDto,
  ): Promise<ResearchJobsResponse> {
    return this.researchService.findJobs(user.id, projectId, dto);
  }

  @Get('sources')
  findSources(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Query() dto: ListSourcesDto,
  ): Promise<SourcesResponse> {
    return this.researchService.findSources(user.id, projectId, dto);
  }

  @Get('sources/:sourceId')
  findSource(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Param('sourceId', new ParseUUIDPipe()) sourceId: string,
  ): Promise<SourceResponse> {
    return this.researchService.findSource(user.id, projectId, sourceId);
  }
}
