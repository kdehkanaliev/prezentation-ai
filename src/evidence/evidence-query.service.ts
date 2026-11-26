import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ListEvidenceDto } from './dto/list-evidence.dto';
import { EvidenceAccessService } from './evidence-access.service';
import {
  EvidenceDetailData,
  EvidenceListResponse,
  EvidenceResponse,
  EVIDENCE_DETAIL_SELECT,
  EVIDENCE_SELECT,
} from './types/evidence.types';

@Injectable()
export class EvidenceQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: EvidenceAccessService,
  ) {}

  async list(
    userId: string,
    projectId: string,
    sourceId: string,
    dto: ListEvidenceDto,
  ): Promise<EvidenceListResponse> {
    await this.access.assertProjectOwnership(userId, projectId);
    await this.access.assertSourceInProject(projectId, sourceId);

    const where = {
      sourceId,
      ...(dto.status ? { validationStatus: dto.status } : {}),
      ...(dto.verificationStatus
        ? { verificationStatus: dto.verificationStatus }
        : {}),
    };

    const [evidence, total] = await this.prisma.$transaction([
      this.prisma.evidence.findMany({
        where,
        select: EVIDENCE_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: (dto.page - 1) * dto.limit,
        take: dto.limit,
      }),
      this.prisma.evidence.count({ where }),
    ]);

    return {
      evidence,
      pagination: {
        page: dto.page,
        limit: dto.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / dto.limit),
      },
    };
  }

  async findOne(
    userId: string,
    projectId: string,
    evidenceId: string,
  ): Promise<EvidenceResponse> {
    await this.access.assertProjectOwnership(userId, projectId);
    await this.access.assertEvidenceInProject(projectId, evidenceId);

    const evidence = await this.prisma.evidence.findFirst({
      where: { id: evidenceId, source: { projectId } },
      select: EVIDENCE_DETAIL_SELECT,
    });

    return { evidence: evidence as unknown as EvidenceDetailData };
  }
}
