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
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  notFoundExample,
  RESEARCH_JOBS_RESPONSE_EXAMPLE,
  RESEARCH_START_RESPONSE_EXAMPLE,
  SOURCES_RESPONSE_EXAMPLE,
  SOURCE_RESPONSE_EXAMPLE,
  TOO_MANY_REQUESTS_EXAMPLE,
  UNAUTHORIZED_EXAMPLE,
  VALIDATION_ERROR_EXAMPLE,
} from '../docs/api-examples';
import { SourceType, VerificationStatus } from '../generated/prisma/enums';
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

@ApiTags('Research')
@ApiBearerAuth()
@Controller('projects/:projectId')
@UseGuards(JwtAuthGuard)
export class ResearchController {
  constructor(private readonly researchService: ResearchService) {}

  @ApiOperation({
    summary: 'Start a research job',
    description: 'Queries OpenAlex and Crossref, saves sources, and returns the created job with a summary. Provider failures are reported in the job and summary rather than as HTTP errors.',
  })
  @ApiParam({ name: 'projectId', description: 'UUID of the owned project', type: String, format: 'uuid' })
  @ApiBody({ type: StartResearchDto })
  @ApiResponse({
    status: 201,
    description: 'Research job completed, partially completed, or failed; inspect job.status.',
    content: { 'application/json': { example: RESEARCH_START_RESPONSE_EXAMPLE } },
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid projectId UUID or request body failed validation.',
    content: { 'application/json': { example: VALIDATION_ERROR_EXAMPLE } },
  })
  @ApiResponse({
    status: 401,
    description: 'Missing, invalid, or expired access token.',
    content: { 'application/json': { example: UNAUTHORIZED_EXAMPLE } },
  })
  @ApiResponse({
    status: 404,
    description: 'Project not found or not owned by the authenticated user.',
    content: { 'application/json': { example: notFoundExample('Project not found') } },
  })
  @ApiResponse({
    status: 429,
    description: 'Global rate limit exceeded.',
    content: { 'application/json': { example: TOO_MANY_REQUESTS_EXAMPLE } },
  })
  @ApiResponse({
    status: 500,
    description: 'Research operation failed after the job was created.',
    content: {
      'application/json': { example: { statusCode: 500, message: 'Research operation failed' } },
    },
  })
  @Post('research')
  @HttpCode(HttpStatus.CREATED)
  start(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Body() dto: StartResearchDto,
  ): Promise<ResearchStartResponse> {
    return this.researchService.start(user.id, projectId, dto);
  }

  @ApiOperation({
    summary: 'List research jobs',
    description: 'Lists research jobs for an owned project, newest first.',
  })
  @ApiParam({ name: 'projectId', description: 'UUID of the owned project', type: String, format: 'uuid' })
  @ApiQuery({ name: 'page', required: false, type: Number, minimum: 1, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, minimum: 1, maximum: 100, example: 20 })
  @ApiResponse({
    status: 200,
    description: 'Paginated research job list.',
    content: { 'application/json': { example: RESEARCH_JOBS_RESPONSE_EXAMPLE } },
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid projectId UUID or query parameters failed validation.',
    content: { 'application/json': { example: VALIDATION_ERROR_EXAMPLE } },
  })
  @ApiResponse({
    status: 401,
    description: 'Missing, invalid, or expired access token.',
    content: { 'application/json': { example: UNAUTHORIZED_EXAMPLE } },
  })
  @ApiResponse({
    status: 404,
    description: 'Project not found or not owned by the authenticated user.',
    content: { 'application/json': { example: notFoundExample('Project not found') } },
  })
  @ApiResponse({
    status: 429,
    description: 'Global rate limit exceeded.',
    content: { 'application/json': { example: TOO_MANY_REQUESTS_EXAMPLE } },
  })
  @Get('research')
  findJobs(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Query() dto: ListResearchJobsDto,
  ): Promise<ResearchJobsResponse> {
    return this.researchService.findJobs(user.id, projectId, dto);
  }

  @ApiOperation({
    summary: 'List saved sources',
    description: 'Lists sources saved for an owned project with optional filters.',
  })
  @ApiParam({ name: 'projectId', description: 'UUID of the owned project', type: String, format: 'uuid' })
  @ApiQuery({ name: 'page', required: false, type: Number, minimum: 1, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, minimum: 1, maximum: 100, example: 20 })
  @ApiQuery({ name: 'status', required: false, enum: VerificationStatus })
  @ApiQuery({ name: 'sourceType', required: false, enum: SourceType })
  @ApiQuery({ name: 'provider', required: false, type: String, maxLength: 50 })
  @ApiResponse({
    status: 200,
    description: 'Paginated source list.',
    content: { 'application/json': { example: SOURCES_RESPONSE_EXAMPLE } },
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid projectId UUID or query parameters failed validation.',
    content: { 'application/json': { example: VALIDATION_ERROR_EXAMPLE } },
  })
  @ApiResponse({
    status: 401,
    description: 'Missing, invalid, or expired access token.',
    content: { 'application/json': { example: UNAUTHORIZED_EXAMPLE } },
  })
  @ApiResponse({
    status: 404,
    description: 'Project not found or not owned by the authenticated user.',
    content: { 'application/json': { example: notFoundExample('Project not found') } },
  })
  @ApiResponse({
    status: 429,
    description: 'Global rate limit exceeded.',
    content: { 'application/json': { example: TOO_MANY_REQUESTS_EXAMPLE } },
  })
  @Get('sources')
  findSources(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Query() dto: ListSourcesDto,
  ): Promise<SourcesResponse> {
    return this.researchService.findSources(user.id, projectId, dto);
  }

  @ApiOperation({
    summary: 'Get one source',
    description: 'Returns a saved source with its abstract and raw provider metadata.',
  })
  @ApiParam({ name: 'projectId', description: 'UUID of the owned project', type: String, format: 'uuid' })
  @ApiParam({ name: 'sourceId', description: 'UUID of the source', type: String, format: 'uuid' })
  @ApiResponse({
    status: 200,
    description: 'Source found.',
    content: { 'application/json': { example: SOURCE_RESPONSE_EXAMPLE } },
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid projectId or sourceId UUID.',
    content: { 'application/json': { example: VALIDATION_ERROR_EXAMPLE } },
  })
  @ApiResponse({
    status: 401,
    description: 'Missing, invalid, or expired access token.',
    content: { 'application/json': { example: UNAUTHORIZED_EXAMPLE } },
  })
  @ApiResponse({
    status: 404,
    description: 'Project not found or source not found in the project.',
    content: {
      'application/json': {
        schema: {
          oneOf: [
            { example: notFoundExample('Project not found') },
            { example: notFoundExample('Source not found') },
          ],
        },
      },
    },
  })
  @ApiResponse({
    status: 429,
    description: 'Global rate limit exceeded.',
    content: { 'application/json': { example: TOO_MANY_REQUESTS_EXAMPLE } },
  })
  @Get('sources/:sourceId')
  findSource(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Param('sourceId', new ParseUUIDPipe()) sourceId: string,
  ): Promise<SourceResponse> {
    return this.researchService.findSource(user.id, projectId, sourceId);
  }
}
