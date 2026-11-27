/**
 * 项目仓储（主文档 12.3 M2-1）。
 * 提供 list / get / create / update / delete / importProject 六个能力；
 * updatedAt 由仓储统一刷新，保证列表排序权威。
 */
import type { ISODate, Project, WorkCalendar } from '@planmini/core';
import { db, PlanMiniDatabase } from './database';
import { newId } from '../lib/id';

export interface CreateProjectInput {
  name: string;
  startDate: ISODate;
  calendar: WorkCalendar;
}

export interface ProjectRepository {
  /** 底层 Dexie 实例（迁移检查与扩展用） */
  readonly database: PlanMiniDatabase;
  /** 全部项目，按 updatedAt 倒序 */
  list(): Promise<Project[]>;
  get(id: string): Promise<Project | undefined>;
  create(input: CreateProjectInput): Promise<Project>;
  /** 覆盖保存并刷新 updatedAt */
  update(project: Project): Promise<void>;
  delete(id: string): Promise<void>;
  /** 导入为新项目：重新分配项目 ID、刷新时间戳，不覆盖现有项目 */
  importProject(project: Project): Promise<Project>;
}

function nowIso(): string {
  return new Date().toISOString();
}

function buildProject(id: string, input: CreateProjectInput, timestamp: string): Project {
  return {
    schemaVersion: 1,
    id,
    name: input.name,
    startDate: input.startDate,
    calendar: input.calendar,
    tasks: [],
    dependencies: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export function createProjectRepository(database: PlanMiniDatabase = db): ProjectRepository {
  return {
    database,

    async list() {
      const projects = await database.projects.orderBy('updatedAt').reverse().toArray();
      return projects;
    },

    async get(id) {
      return database.projects.get(id);
    },

    async create(input) {
      const timestamp = nowIso();
      const project = buildProject(newId(), input, timestamp);
      await database.projects.put(project);
      return project;
    },

    async update(project) {
      await database.projects.put({ ...project, updatedAt: nowIso() });
    },

    async delete(id) {
      await database.projects.delete(id);
    },

    async importProject(project) {
      const timestamp = nowIso();
      const imported: Project = {
        ...project,
        id: newId(),
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      await database.projects.put(imported);
      return imported;
    },
  };
}

/** 应用默认仓储单例 */
export const projectRepository: ProjectRepository = createProjectRepository();
