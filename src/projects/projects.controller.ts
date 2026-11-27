import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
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
  badRequestExample,
  conflictExample,
  notFoundExample,
  PROJECT_DELETED_EXAMPLE,
  PROJECT_LIST_RESPONSE_EXAMPLE,
  PROJECT_RESPONSE_EXAMPLE,
  TOO_MANY_REQUESTS_EXAMPLE,
  UNAUTHORIZED_EXAMPLE,
  VALIDATION_ERROR_EXAMPLE,
} from '../docs/api-examples';
import { ProjectStatus, ProjectType } from '../generated/prisma/enums';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateProjectDto } from './dto/create-project.dto';
import { ListProjectsDto } from './dto/list-projects.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { ProjectsService } from './projects.service';
import {
  ProjectListResponse,
  ProjectMessageResponse,
  ProjectResponse,
} from './projects.types';

@ApiTags('Projects')
@ApiBearerAuth()
@Controller('projects')
@UseGuards(JwtAuthGuard)
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @ApiOperation({
    summary: 'Create a project',
    description: 'Creates a project owned by the authenticated user; userId cannot be supplied by the client.',
  })
  @ApiBody({ type: CreateProjectDto })
  @ApiResponse({
    status: 201,
    description: 'Project created.',
    content: { 'application/json': { example: PROJECT_RESPONSE_EXAMPLE } },
  })
  @ApiResponse({
    status: 400,
    description: 'Request body failed validation or contained an unknown field.',
    content: { 'application/json': { example: VALIDATION_ERROR_EXAMPLE } },
  })
  @ApiResponse({
    status: 401,
    description: 'Missing, invalid, or expired access token.',
    content: { 'application/json': { example: UNAUTHORIZED_EXAMPLE } },
  })
  @ApiResponse({
    status: 429,
    description: 'Global rate limit exceeded.',
    content: { 'application/json': { example: TOO_MANY_REQUESTS_EXAMPLE } },
  })
  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateProjectDto,
  ): Promise<ProjectResponse> {
    return this.projectsService.create(user.id, dto);
  }

  @ApiOperation({
    summary: 'List projects',
    description: 'Lists only projects owned by the authenticated user, ordered by creation time descending.',
  })
  @ApiQuery({ name: 'page', required: false, type: Number, minimum: 1, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, minimum: 1, maximum: 100, example: 20 })
  @ApiQuery({ name: 'status', required: false, enum: ProjectStatus })
  @ApiQuery({ name: 'projectType', required: false, enum: ProjectType })
  @ApiResponse({
    status: 200,
    description: 'Paginated project list.',
    content: { 'application/json': { example: PROJECT_LIST_RESPONSE_EXAMPLE } },
  })
  @ApiResponse({
    status: 400,
    description: 'Query parameters failed validation or contained an unknown field.',
    content: { 'application/json': { example: VALIDATION_ERROR_EXAMPLE } },
  })
  @ApiResponse({
    status: 401,
    description: 'Missing, invalid, or expired access token.',
    content: { 'application/json': { example: UNAUTHORIZED_EXAMPLE } },
  })
  @ApiResponse({
    status: 429,
    description: 'Global rate limit exceeded.',
    content: { 'application/json': { example: TOO_MANY_REQUESTS_EXAMPLE } },
  })
  @Get()
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() dto: ListProjectsDto,
  ): Promise<ProjectListResponse> {
    return this.projectsService.findAll(user.id, dto);
  }

  @ApiOperation({
    summary: 'Get one project',
    description: 'Returns a project only if it is owned by the authenticated user.',
  })
  @ApiParam({ name: 'id', description: 'Project identifier', type: String })
  @ApiResponse({
    status: 200,
    description: 'Project found.',
    content: { 'application/json': { example: PROJECT_RESPONSE_EXAMPLE } },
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
  @Get(':id')
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ProjectResponse> {
    return this.projectsService.findOne(user.id, id);
  }

  @ApiOperation({
    summary: 'Update a project',
    description: 'Updates at least one project field; ownership is taken from the access token.',
  })
  @ApiParam({ name: 'id', description: 'Project identifier', type: String })
  @ApiBody({ type: UpdateProjectDto })
  @ApiResponse({
    status: 200,
    description: 'Project updated.',
    content: { 'application/json': { example: PROJECT_RESPONSE_EXAMPLE } },
  })
  @ApiResponse({
    status: 400,
    description: 'Request body failed validation, contained an unknown field, or was empty.',
    content: {
      'application/json': {
        schema: {
          oneOf: [
            { example: VALIDATION_ERROR_EXAMPLE },
            { example: badRequestExample('At least one project field must be provided') },
          ],
        },
      },
    },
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
  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateProjectDto,
  ): Promise<ProjectResponse> {
    return this.projectsService.update(user.id, id, dto);
  }

  @ApiOperation({
    summary: 'Delete a project',
    description: 'Deletes an owned project only when it has no dependent academic records.',
  })
  @ApiParam({ name: 'id', description: 'Project identifier', type: String })
  @ApiResponse({
    status: 200,
    description: 'Project deleted.',
    content: { 'application/json': { example: PROJECT_DELETED_EXAMPLE } },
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
    status: 409,
    description: 'Project has dependent academic records and cannot be deleted.',
    content: {
      'application/json': {
        example: conflictExample('Project cannot be deleted while its academic records exist'),
      },
    },
  })
  @ApiResponse({
    status: 429,
    description: 'Global rate limit exceeded.',
    content: { 'application/json': { example: TOO_MANY_REQUESTS_EXAMPLE } },
  })
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ProjectMessageResponse> {
    return this.projectsService.remove(user.id, id);
  }
}
