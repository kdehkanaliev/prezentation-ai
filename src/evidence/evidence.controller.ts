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

@Controller('projects/:projectId')
@UseGuards(JwtAuthGuard)
export class EvidenceController {
  constructor(
    private readonly extraction: EvidenceExtractionService,
    private readonly query: EvidenceQueryService,
    private readonly validation: EvidenceValidationService,
  ) {}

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

  @Get('sources/:sourceId/evidence')
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Param('sourceId', new ParseUUIDPipe()) sourceId: string,
    @Query() dto: ListEvidenceDto,
  ): Promise<EvidenceListResponse> {
    return this.query.list(user.id, projectId, sourceId, dto);
  }

  @Get('evidence/:evidenceId')
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Param('evidenceId', new ParseUUIDPipe()) evidenceId: string,
  ): Promise<EvidenceResponse> {
    return this.query.findOne(user.id, projectId, evidenceId);
  }

  @Post('evidence/:evidenceId/validate')
  validate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Param('evidenceId', new ParseUUIDPipe()) evidenceId: string,
  ): Promise<ValidationResponse> {
    return this.validation.validateOne(user.id, projectId, evidenceId);
  }

  @Post('evidence/validate-all')
  validateAll(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Body() dto: ValidateAllEvidenceDto,
  ): Promise<ValidateAllResponse> {
    return this.validation.validateAll(user.id, projectId, dto);
  }
}
