import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

const PROJECT_NOT_FOUND = 'Project not found';
const SOURCE_NOT_FOUND = 'Source not found';
const EVIDENCE_NOT_FOUND = 'Evidence not found';

@Injectable()
export class EvidenceAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async assertProjectOwnership(
    userId: string,
    projectId: string,
  ): Promise<void> {
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, userId },
      select: { id: true },
    });

    if (!project) {
      throw new NotFoundException(PROJECT_NOT_FOUND);
    }
  }

  async assertSourceInProject(
    projectId: string,
    sourceId: string,
  ): Promise<any> {
    const source = await this.prisma.source.findFirst({
      where: { id: sourceId, projectId },
      select: {
        id: true,
        projectId: true,
        title: true,
        url: true,
        doi: true,
        abstract: true,
        publisher: true,
        sourceName: true,
        provider: true,
        rawMetadata: true,
      },
    });

    if (!source) {
      throw new NotFoundException(SOURCE_NOT_FOUND);
    }

    return source;
  }

  async assertEvidenceInProject(
    projectId: string,
    evidenceId: string,
  ): Promise<any> {
    const evidence = await this.prisma.evidence.findFirst({
      where: { id: evidenceId, source: { projectId } },
      select: {
        id: true,
        sourceId: true,
        claim: true,
        extractedText: true,
        pageNumber: true,
        sectionTitle: true,
        evidenceType: true,
        confidence: true,
        verificationStatus: true,
        validationStatus: true,
        source: {
          select: {
            id: true,
            projectId: true,
            title: true,
            url: true,
          },
        },
      },
    });

    if (!evidence) {
      throw new NotFoundException(EVIDENCE_NOT_FOUND);
    }

    return evidence;
  }
}
