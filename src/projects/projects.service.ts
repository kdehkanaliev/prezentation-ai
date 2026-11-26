import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateProjectDto } from './dto/create-project.dto';
import { ListProjectsDto } from './dto/list-projects.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import {
  PROJECT_SELECT,
  ProjectListResponse,
  ProjectMessageResponse,
  ProjectResponse,
} from './projects.types';

const PROJECT_NOT_FOUND = 'Project not found';
const PROJECT_HAS_ACADEMIC_RECORDS =
  'Project cannot be deleted while its academic records exist';
const EMPTY_PROJECT_UPDATE = 'At least one project field must be provided';

@Injectable()
export class ProjectsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    userId: string,
    dto: CreateProjectDto,
  ): Promise<ProjectResponse> {
    const project = await this.prisma.project.create({
      data: {
        userId,
        title: dto.title,
        topic: dto.topic,
        subject: dto.subject,
        language: dto.language,
        projectType: dto.projectType,
        ...(dto.status ? { status: dto.status } : {}),
      },
      select: PROJECT_SELECT,
    });

    return { project };
  }

  async findAll(
    userId: string,
    dto: ListProjectsDto,
  ): Promise<ProjectListResponse> {
    const where = {
      userId,
      ...(dto.status ? { status: dto.status } : {}),
      ...(dto.projectType ? { projectType: dto.projectType } : {}),
    };

    const [projects, total] = await this.prisma.$transaction([
      this.prisma.project.findMany({
        where,
        select: PROJECT_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: (dto.page - 1) * dto.limit,
        take: dto.limit,
      }),
      this.prisma.project.count({ where }),
    ]);

    return {
      projects,
      pagination: {
        page: dto.page,
        limit: dto.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / dto.limit),
      },
    };
  }

  async findOne(userId: string, id: string): Promise<ProjectResponse> {
    const project = await this.prisma.project.findFirst({
      where: { id, userId },
      select: PROJECT_SELECT,
    });

    if (!project) {
      throw new NotFoundException(PROJECT_NOT_FOUND);
    }

    return { project };
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateProjectDto,
  ): Promise<ProjectResponse> {
    const hasUpdates = Object.values(dto).some(
      (value) => value !== undefined,
    );

    if (!hasUpdates) {
      throw new BadRequestException(EMPTY_PROJECT_UPDATE);
    }

    return this.prisma.$transaction(async (transaction) => {
      const result = await transaction.project.updateMany({
        where: { id, userId },
        data: { ...dto },
      });

      if (result.count === 0) {
        throw new NotFoundException(PROJECT_NOT_FOUND);
      }

      const project = await transaction.project.findFirst({
        where: { id, userId },
        select: PROJECT_SELECT,
      });

      if (!project) {
        throw new NotFoundException(PROJECT_NOT_FOUND);
      }

      return { project };
    });
  }

  async remove(
    userId: string,
    id: string,
  ): Promise<ProjectMessageResponse> {
    try {
      return await this.prisma.$transaction(async (transaction) => {
        const result = await transaction.project.deleteMany({
          where: { id, userId },
        });

        if (result.count === 0) {
          throw new NotFoundException(PROJECT_NOT_FOUND);
        }

        return { message: 'Project deleted' };
      });
    } catch (error) {
      if (this.isForeignKeyConstraintError(error)) {
        throw new ConflictException(PROJECT_HAS_ACADEMIC_RECORDS);
      }

      throw error;
    }
  }

  private isForeignKeyConstraintError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: unknown }).code === 'P2003'
    );
  }
}
