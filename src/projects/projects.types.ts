import { ProjectStatus, ProjectType } from '../generated/prisma/enums';

export interface ProjectData {
  id: string;
  title: string;
  topic: string;
  subject: string;
  language: string;
  projectType: ProjectType;
  status: ProjectStatus;
  createdAt: Date;
  updatedAt: Date;
}

export const PROJECT_SELECT = {
  id: true,
  title: true,
  topic: true,
  subject: true,
  language: true,
  projectType: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} as const;

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ProjectResponse {
  project: ProjectData;
}

export interface ProjectListResponse {
  projects: ProjectData[];
  pagination: PaginationMeta;
}

export interface ProjectMessageResponse {
  message: string;
}
