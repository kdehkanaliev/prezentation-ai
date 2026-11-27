import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  GENERATE_CONTENT_RESPONSE_EXAMPLE,
  notFoundExample,
  serviceUnavailableExample,
  TOO_MANY_REQUESTS_EXAMPLE,
  UNAUTHORIZED_EXAMPLE,
  VALIDATION_ERROR_EXAMPLE,
} from '../docs/api-examples';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GenerateContentDto } from './dto/generate-content.dto';
import { GenerationService } from './generation.service';
import { GenerateContentResponse } from './types/generation.types';

@ApiTags('Generation')
@ApiBearerAuth()
@Controller('projects/:projectId')
@UseGuards(JwtAuthGuard)
export class GenerationController {
  constructor(private readonly generation: GenerationService) {}

  @ApiOperation({
    summary: 'Generate academic content',
    description: 'Generates a versioned outline, sections, and source-linked citations from validated evidence in an owned project. Insufficient evidence and provider fallbacks are reported in the response.',
  })
  @ApiParam({ name: 'projectId', description: 'UUID of the owned project', type: String, format: 'uuid' })
  @ApiBody({ type: GenerateContentDto })
  @ApiResponse({
    status: 201,
    description: 'Generated outline, sections, and summary.',
    content: { 'application/json': { example: GENERATE_CONTENT_RESPONSE_EXAMPLE } },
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
    status: 503,
    description: 'AI service unavailable while generating an outline with sources present.',
    content: { 'application/json': { example: serviceUnavailableExample('AI service unavailable') } },
  })
  @Post('generate')
  @HttpCode(HttpStatus.CREATED)
  generate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Body() dto: GenerateContentDto,
  ): Promise<GenerateContentResponse> {
    return this.generation.generate(user.id, projectId, dto);
  }
}
