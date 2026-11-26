import {
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import {
  ResearchJobStatus,
  VerificationStatus,
} from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { ListResearchJobsDto } from './dto/list-research-jobs.dto';
import { ListSourcesDto } from './dto/list-sources.dto';
import { StartResearchDto } from './dto/start-research.dto';
import {
  NormalizedSource,
  ResearchProvider,
} from './interfaces/research-provider.interface';
import { RESEARCH_CONFIG, RESEARCH_PROVIDERS } from './research.constants';
import { ResearchConfig } from './research.config';
import {
  PaginationMeta,
  ProviderFailure,
  ResearchJobData,
  ResearchJobsResponse,
  ResearchStartResponse,
  SourceResponse,
  SourceDetailData,
  SourcesResponse,
  RESEARCH_JOB_SELECT,
  SOURCE_DETAIL_SELECT,
  SOURCE_SELECT,
} from './types/research.types';
import {
  cleanStringArray,
  cleanText,
  isHttpUrl,
  normalizeDoi,
  normalizeUrl,
  toJsonObject,
  truncate,
} from './utils/metadata.utils';

const PROJECT_NOT_FOUND = 'Project not found';
const SOURCE_NOT_FOUND = 'Source not found';
const PROVIDER_FAILURE_MESSAGE = 'Provider search failed';
const SYSTEM_FAILURE_MESSAGE = 'Research operation failed';

interface PreparedSource extends NormalizedSource {
  normalizedDoi: string | null;
  normalizedUrl: string;
}

type JobUpdate = {
  status?: ResearchJobStatus;
  progress?: number;
  foundCount?: number;
  validatedCount?: number;
  savedCount?: number;
  errors?: ProviderFailure[] | null;
  completedAt?: Date;
};

@Injectable()
export class ResearchService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(RESEARCH_PROVIDERS)
    private readonly providers: ResearchProvider[],
    @Inject(RESEARCH_CONFIG) private readonly config: ResearchConfig,
  ) {}

  async start(
    userId: string,
    projectId: string,
    dto: StartResearchDto,
  ): Promise<ResearchStartResponse> {
    await this.assertProjectOwnership(userId, projectId);

    const query = dto.query.trim();
    const limit = Math.min(
      dto.limit ?? this.config.defaultLimit,
      this.config.maxLimit,
    );
    const job = await this.prisma.researchJob.create({
      data: {
        projectId,
        searchQuery: query,
        resultLimit: limit,
        status: ResearchJobStatus.RUNNING,
        progress: 5,
        startedAt: new Date(),
      },
      select: RESEARCH_JOB_SELECT,
    });

    try {
      const results = await Promise.allSettled(
        this.providers.map((provider) => provider.search(query, limit)),
      );
      const rawSources: NormalizedSource[] = [];
      const failedProviders: ProviderFailure[] = [];

      results.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          rawSources.push(...result.value);
          return;
        }

        failedProviders.push({
          provider: this.providers[index].name,
          message: PROVIDER_FAILURE_MESSAGE,
        });
      });

      await this.updateJob(job.id, {
        progress: 35,
        foundCount: rawSources.length,
      });

      const validSources = this.validateSources(rawSources);
      const preparedSources = this.deduplicate(validSources);
      const duplicateCount = validSources.length - preparedSources.length;

      await this.updateJob(job.id, {
        progress: 55,
        validatedCount: validSources.length,
      });

      const savedCount = await this.saveSources(
        projectId,
        job.id,
        preparedSources,
      );
      const status =
        failedProviders.length === this.providers.length
          ? ResearchJobStatus.FAILED
          : ResearchJobStatus.COMPLETED;

      const finalJob = await this.updateJob(job.id, {
        status,
        progress: 100,
        foundCount: rawSources.length,
        validatedCount: validSources.length,
        savedCount,
        errors: failedProviders.length > 0 ? failedProviders : null,
        completedAt: new Date(),
      });

      return {
        job: finalJob,
        summary: {
          found: rawSources.length,
          validated: validSources.length,
          saved: savedCount,
          duplicates: duplicateCount,
          verified: 0,
          failedProviders,
        },
      };
    } catch {
      await this.updateJob(job.id, {
        status: ResearchJobStatus.FAILED,
        progress: 100,
        completedAt: new Date(),
        errors: [{ provider: 'system', message: SYSTEM_FAILURE_MESSAGE }],
      });

      throw new InternalServerErrorException(SYSTEM_FAILURE_MESSAGE);
    }
  }

  async findJobs(
    userId: string,
    projectId: string,
    dto: ListResearchJobsDto,
  ): Promise<ResearchJobsResponse> {
    await this.assertProjectOwnership(userId, projectId);

    const where = { projectId };
    const [jobs, total] = await this.prisma.$transaction([
      this.prisma.researchJob.findMany({
        where,
        select: RESEARCH_JOB_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: (dto.page - 1) * dto.limit,
        take: dto.limit,
      }),
      this.prisma.researchJob.count({ where }),
    ]);

    return {
      jobs: jobs as ResearchJobData[],
      pagination: this.pagination(dto.page, dto.limit, total),
    };
  }

  async findSources(
    userId: string,
    projectId: string,
    dto: ListSourcesDto,
  ): Promise<SourcesResponse> {
    await this.assertProjectOwnership(userId, projectId);

    const where = {
      projectId,
      ...(dto.status ? { verificationStatus: dto.status } : {}),
      ...(dto.sourceType ? { sourceType: dto.sourceType } : {}),
      ...(dto.provider ? { provider: dto.provider } : {}),
    };
    const [sources, total] = await this.prisma.$transaction([
      this.prisma.source.findMany({
        where,
        select: SOURCE_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: (dto.page - 1) * dto.limit,
        take: dto.limit,
      }),
      this.prisma.source.count({ where }),
    ]);

    return {
      sources,
      pagination: this.pagination(dto.page, dto.limit, total),
    };
  }

  async findSource(
    userId: string,
    projectId: string,
    sourceId: string,
  ): Promise<SourceResponse> {
    await this.assertProjectOwnership(userId, projectId);

    const source = await this.prisma.source.findFirst({
      where: { id: sourceId, projectId },
      select: SOURCE_DETAIL_SELECT,
    });

    if (!source) {
      throw new NotFoundException(SOURCE_NOT_FOUND);
    }

    return { source: source as SourceDetailData };
  }

  private async assertProjectOwnership(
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

  private validateSources(sources: NormalizedSource[]): NormalizedSource[] {
    return sources
      .map((source) => ({
        ...source,
        title: cleanText(source.title, 10000) ?? '',
        url: cleanText(source.url) ?? '',
        authors: cleanStringArray(source.authors),
      }))
      .filter((source) => source.title.length > 0 && isHttpUrl(source.url));
  }

  private deduplicate(sources: NormalizedSource[]): PreparedSource[] {
    const seenDois = new Set<string>();
    const seenUrls = new Set<string>();
    const prepared: PreparedSource[] = [];

    for (const source of sources) {
      const normalizedDoi = normalizeDoi(source.doi);
      const normalizedUrl = normalizeUrl(source.url);

      if (!normalizedUrl) {
        continue;
      }

      if (normalizedDoi && seenDois.has(normalizedDoi)) {
        continue;
      }

      if (seenUrls.has(normalizedUrl)) {
        continue;
      }

      if (normalizedDoi) {
        seenDois.add(normalizedDoi);
      }

      seenUrls.add(normalizedUrl);
      prepared.push({
        ...source,
        doi: normalizedDoi,
        normalizedDoi,
        normalizedUrl,
      });
    }

    return prepared;
  }

  private async saveSources(
    projectId: string,
    researchJobId: string,
    sources: PreparedSource[],
  ): Promise<number> {
    let saved = 0;

    await this.prisma.$transaction(async (transaction) => {
      for (const source of sources) {
        const matches: any[] = [];

        if (source.normalizedDoi) {
          matches.push({ doi: source.normalizedDoi });
        }

        matches.push({ urlNormalized: source.normalizedUrl });

        if (source.externalId) {
          matches.push({
            provider: source.provider,
            externalId: source.externalId,
          });
        }

        const existing = await transaction.source.findFirst({
          where: { projectId, OR: matches },
          select: { id: true },
        });

        if (existing) {
          continue;
        }

        const authors = cleanStringArray(source.authors);
        const author = truncate(authors.join(', '), 255) || null;

        await transaction.source.create({
          data: {
            projectId,
            researchJobId,
            title: source.title,
            url: source.url,
            urlNormalized: source.normalizedUrl,
            doi: source.normalizedDoi,
            author,
            authors,
            abstract: cleanText(source.abstract, 50000),
            publisher: cleanText(source.publisher, 255),
            sourceName: cleanText(source.sourceName, 255),
            provider: source.provider,
            externalId: cleanText(source.externalId, 255),
            publishedAt: source.publishedAt,
            sourceType: source.sourceType,
            verificationStatus: VerificationStatus.UNVERIFIED,
            rawMetadata: toJsonObject(source.rawMetadata) as any,
          },
        });

        saved += 1;
      }
    });

    return saved;
  }

  private async updateJob(
    jobId: string,
    data: JobUpdate,
  ): Promise<ResearchJobData> {
    const job = await this.prisma.researchJob.update({
      where: { id: jobId },
      data: {
        ...(data.status ? { status: data.status } : {}),
        ...(data.progress !== undefined ? { progress: data.progress } : {}),
        ...(data.foundCount !== undefined
          ? { foundCount: data.foundCount }
          : {}),
        ...(data.validatedCount !== undefined
          ? { validatedCount: data.validatedCount }
          : {}),
        ...(data.savedCount !== undefined
          ? { savedCount: data.savedCount }
          : {}),
        ...(data.errors !== undefined ? { errors: data.errors as any } : {}),
        ...(data.completedAt ? { completedAt: data.completedAt } : {}),
      },
      select: RESEARCH_JOB_SELECT,
    });

    return job as ResearchJobData;
  }

  private pagination(
    page: number,
    limit: number,
    total: number,
  ): PaginationMeta {
    return {
      page,
      limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    };
  }
}
