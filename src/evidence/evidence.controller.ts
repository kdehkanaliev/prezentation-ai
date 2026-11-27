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
  EVIDENCE_LIST_RESPONSE_EXAMPLE,
  EVIDENCE_RESPONSE_EXAMPLE,
  EXTRACTION_START_RESPONSE_EXAMPLE,
  notFoundExample,
  TOO_MANY_REQUESTS_EXAMPLE,
  UNAUTHORIZED_EXAMPLE,
  VALIDATION_ERROR_EXAMPLE,
  VALIDATION_RESPONSE_EXAMPLE,
  VALIDATE_ALL_RESPONSE_EXAMPLE,
} from '../docs/api-examples';
import { EvidenceValidationStatus, VerificationStatus } from '../generated/prisma/enums';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { EvidenceExtractionService } from './evidence-extraction.service';
import { EvidenceQueryService } from './evidence-query.service';
import { EvidenceValidationService } from './evidence-validation.service';
import { ListEvidenceDto } from './dto/list-evidence.dto';
import { StartEvidenceExtractionDto } from './dto/start-evidence-extraction.dto';
import { ValidateAllEvidenceDto } from './dto/validate-all-evidence.dto';
import {
  EvidenceListResponse,
  EvidenceResponse,
  ExtractionStartResponse,
  ValidateAllResponse,
  ValidationResponse,
} from './types/evidence.types';

@ApiTags('Evidence')
@ApiBearerAuth()
@Controller('projects/:projectId')
@UseGuards(JwtAuthGuard)
export class EvidenceController {
  constructor(
    private readonly extraction: EvidenceExtractionService,
    private readonly query: EvidenceQueryService,
    private readonly validation: EvidenceValidationService,
  ) {}

  @ApiOperation({
    summary: 'Extract evidence from a source',
    description: 'Retrieves source content, chunks it, and saves traceable evidence. Content or AI failures are reflected in the job status and summary, not as HTTP errors.',
  })
  @ApiParam({ name: 'projectId', description: 'UUID of the owned project', type: String, format: 'uuid' })
  @ApiParam({ name: 'sourceId', description: 'UUID of the source', type: String, format: 'uuid' })
  @ApiBody({ type: StartEvidenceExtractionDto })
  @ApiResponse({
    status: 201,
    description: 'Extraction job completed, partially completed, or failed; inspect job.status.',
    content: { 'application/json': { example: EXTRACTION_START_RESPONSE_EXAMPLE } },
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid UUID or request body failed validation.',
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
  @Post('sources/:sourceId/evidence/extract')
  @HttpCode(HttpStatus.CREATED)
  extract(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Param('sourceId', new ParseUUIDPipe()) sourceId: string,
    @Body() dto: StartEvidenceExtractionDto,
  ): Promise<ExtractionStartResponse> {
    return this.extraction.extract(user.id, projectId, sourceId, dto);
  }

  @ApiOperation({
    summary: 'List evidence for a source',
    description: 'Lists evidence for a source in an owned project with optional status filters.',
  })
  @ApiParam({ name: 'projectId', description: 'UUID of the owned project', type: String, format: 'uuid' })
  @ApiParam({ name: 'sourceId', description: 'UUID of the source', type: String, format: 'uuid' })
  @ApiQuery({ name: 'page', required: false, type: Number, minimum: 1, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, minimum: 1, maximum: 100, example: 20 })
  @ApiQuery({ name: 'status', required: false, enum: EvidenceValidationStatus })
  @ApiQuery({ name: 'verificationStatus', required: false, enum: VerificationStatus })
  @ApiResponse({
    status: 200,
    description: 'Paginated evidence list.',
    content: { 'application/json': { example: EVIDENCE_LIST_RESPONSE_EXAMPLE } },
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid UUID or query parameters failed validation.',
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
  @Get('sources/:sourceId/evidence')
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Param('sourceId', new ParseUUIDPipe()) sourceId: string,
    @Query() dto: ListEvidenceDto,
  ): Promise<EvidenceListResponse> {
    return this.query.list(user.id, projectId, sourceId, dto);
  }

  @ApiOperation({
    summary: 'Get one evidence item',
    description: 'Returns an evidence item with metadata, validation metadata, and its source reference.',
  })
  @ApiParam({ name: 'projectId', description: 'UUID of the owned project', type: String, format: 'uuid' })
  @ApiParam({ name: 'evidenceId', description: 'UUID of the evidence item', type: String, format: 'uuid' })
  @ApiResponse({
    status: 200,
    description: 'Evidence found.',
    content: { 'application/json': { example: EVIDENCE_RESPONSE_EXAMPLE } },
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid projectId or evidenceId UUID.',
    content: { 'application/json': { example: VALIDATION_ERROR_EXAMPLE } },
  })
  @ApiResponse({
    status: 401,
    description: 'Missing, invalid, or expired access token.',
    content: { 'application/json': { example: UNAUTHORIZED_EXAMPLE } },
  })
  @ApiResponse({
    status: 404,
    description: 'Project not found or evidence not found in the project.',
    content: {
      'application/json': {
        schema: {
          oneOf: [
            { example: notFoundExample('Project not found') },
            { example: notFoundExample('Evidence not found') },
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
  @Get('evidence/:evidenceId')
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Param('evidenceId', new ParseUUIDPipe()) evidenceId: string,
  ): Promise<EvidenceResponse> {
    return this.query.findOne(user.id, projectId, evidenceId);
  }

  @ApiOperation({
    summary: 'Validate one evidence item',
    description: 'Runs deterministic traceability checks and an AI support assessment, then persists the validation result. No request body is read.',
  })
  @ApiParam({ name: 'projectId', description: 'UUID of the owned project', type: String, format: 'uuid' })
  @ApiParam({ name: 'evidenceId', description: 'UUID of the evidence item', type: String, format: 'uuid' })
  @ApiResponse({
    status: 201,
    description: 'Validation result. AI or source-content failures may produce a NEEDS_REVIEW result with a 201 response.',
    content: { 'application/json': { example: VALIDATION_RESPONSE_EXAMPLE } },
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid projectId or evidenceId UUID.',
    content: { 'application/json': { example: VALIDATION_ERROR_EXAMPLE } },
  })
  @ApiResponse({
    status: 401,
    description: 'Missing, invalid, or expired access token.',
    content: { 'application/json': { example: UNAUTHORIZED_EXAMPLE } },
  })
  @ApiResponse({
    status: 404,
    description: 'Project not found or evidence not found in the project.',
    content: {
      'application/json': {
        schema: {
          oneOf: [
            { example: notFoundExample('Project not found') },
            { example: notFoundExample('Evidence not found') },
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
  @Post('evidence/:evidenceId/validate')
  validate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Param('evidenceId', new ParseUUIDPipe()) evidenceId: string,
  ): Promise<ValidationResponse> {
    return this.validation.validateOne(user.id, projectId, evidenceId);
  }

  @ApiOperation({
    summary: 'Validate pending evidence in bulk',
    description: 'Validates up to limit pending or revalidation-requested evidence items, oldest first.',
  })
  @ApiParam({ name: 'projectId', description: 'UUID of the owned project', type: String, format: 'uuid' })
  @ApiBody({ type: ValidateAllEvidenceDto })
  @ApiResponse({
    status: 201,
    description: 'Per-item validation results and a status-count summary.',
    content: { 'application/json': { example: VALIDATE_ALL_RESPONSE_EXAMPLE } },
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
    description: 'Project not found or an evidence item no longer exists.',
    content: {
      'application/json': {
        schema: {
          oneOf: [
            { example: notFoundExample('Project not found') },
            { example: notFoundExample('Evidence not found') },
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
  @Post('evidence/validate-all')
  validateAll(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Body() dto: ValidateAllEvidenceDto,
  ): Promise<ValidateAllResponse> {
    return this.validation.validateAll(user.id, projectId, dto);
  }
}
