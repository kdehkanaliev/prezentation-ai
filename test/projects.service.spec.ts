import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { ProjectStatus, ProjectType } from '../src/generated/prisma/enums';
import { CreateProjectDto } from '../src/projects/dto/create-project.dto';
import { ListProjectsDto } from '../src/projects/dto/list-projects.dto';
import { UpdateProjectDto } from '../src/projects/dto/update-project.dto';
import { ProjectsService } from '../src/projects/projects.service';

const USER_ID = 'owner-user-id';

describe('ProjectsService (unit)', () => {
  let prisma: any;
  let service: ProjectsService;

  beforeEach(() => {
    prisma = {
      project: {
        create: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        findFirst: jest.fn(),
        updateMany: jest.fn(),
        deleteMany: jest.fn(),
      },
      $transaction: jest.fn(async (argument: any) =>
        Array.isArray(argument)
          ? Promise.all(argument)
          : argument(prisma),
      ),
    };

    service = new ProjectsService(prisma);
  });

  it('creates a project with the authenticated user id and ignores a client-supplied user id', async () => {
    const dto = {
      userId: 'attacker-user-id',
      title: 'Quarterly strategy',
      topic: 'Market expansion',
      subject: 'Business',
      language: 'en',
      projectType: ProjectType.PRESENTATION,
    } as unknown as CreateProjectDto;
    const created = {
      id: 'project-1',
      title: dto.title,
      topic: dto.topic,
      subject: dto.subject,
      language: dto.language,
      projectType: dto.projectType,
      status: ProjectStatus.DRAFT,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    prisma.project.create.mockResolvedValue(created);

    await expect(service.create(USER_ID, dto)).resolves.toEqual({
      project: created,
    });

    const args = prisma.project.create.mock.calls[0][0];
    expect(args.data.userId).toBe(USER_ID);
    expect(args.data.userId).not.toBe('attacker-user-id');
    expect(args.select).not.toHaveProperty('userId');
  });

  it('applies ownership, filters, and pagination when listing projects', async () => {
    const dto = Object.assign(new ListProjectsDto(), {
      page: 2,
      limit: 2,
      status: ProjectStatus.IN_PROGRESS,
      projectType: ProjectType.RESEARCH_PAPER,
    });
    const expectedWhere = {
      userId: USER_ID,
      status: ProjectStatus.IN_PROGRESS,
      projectType: ProjectType.RESEARCH_PAPER,
    };

    prisma.project.findMany.mockResolvedValue([]);
    prisma.project.count.mockResolvedValue(5);

    const result = await service.findAll(USER_ID, dto);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expectedWhere,
        skip: 2,
        take: 2,
      }),
    );
    expect(prisma.project.count).toHaveBeenCalledWith({
      where: expectedWhere,
    });
    expect(result).toEqual({
      projects: [],
      pagination: {
        page: 2,
        limit: 2,
        total: 5,
        totalPages: 3,
      },
    });
  });

  it('returns not found when a project does not belong to the authenticated user', async () => {
    prisma.project.findFirst.mockResolvedValue(null);

    await expect(service.findOne(USER_ID, 'project-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );

    expect(prisma.project.findFirst).toHaveBeenCalledWith({
      where: { id: 'project-1', userId: USER_ID },
      select: expect.any(Object),
    });
  });

  it('updates a project using a compound ownership where clause', async () => {
    const dto = Object.assign(new UpdateProjectDto(), { title: 'Updated title' });
    const updated = { id: 'project-1', title: 'Updated title' };

    prisma.project.updateMany.mockResolvedValue({ count: 1 });
    prisma.project.findFirst.mockResolvedValue(updated);

    await expect(
      service.update(USER_ID, 'project-1', dto),
    ).resolves.toEqual({ project: updated });

    expect(prisma.project.updateMany).toHaveBeenCalledWith({
      where: { id: 'project-1', userId: USER_ID },
      data: { title: 'Updated title' },
    });
    expect(prisma.project.findFirst).toHaveBeenCalledWith({
      where: { id: 'project-1', userId: USER_ID },
      select: expect.any(Object),
    });
  });

  it('does not update or expose a project owned by another user', async () => {
    prisma.project.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.update(USER_ID, 'project-1', { title: 'Changed' } as UpdateProjectDto),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.project.findFirst).not.toHaveBeenCalled();
  });

  it('rejects an empty project update', async () => {
    await expect(
      service.update(USER_ID, 'project-1', new UpdateProjectDto()),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('deletes an owned project using a compound ownership where clause', async () => {
    prisma.project.deleteMany.mockResolvedValue({ count: 1 });

    await expect(service.remove(USER_ID, 'project-1')).resolves.toEqual({
      message: 'Project deleted',
    });

    expect(prisma.project.deleteMany).toHaveBeenCalledWith({
      where: { id: 'project-1', userId: USER_ID },
    });
  });

  it('does not delete a project owned by another user', async () => {
    prisma.project.deleteMany.mockResolvedValue({ count: 0 });

    await expect(service.remove(USER_ID, 'project-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('maps a foreign key constraint error to a conflict without deleting related records', async () => {
    prisma.project.deleteMany.mockRejectedValue({ code: 'P2003' });

    await expect(service.remove(USER_ID, 'project-1')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
