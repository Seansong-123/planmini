import Dexie, { type Table } from 'dexie';
import type { Project } from '@planmini/core';

/** Dexie 数据库名（主文档 5.3） */
export const DB_NAME = 'planmini';

/**
 * PlanMini IndexedDB 数据库（主文档 5.1/12.3 M2-1）。
 * 表 projects：主键 id，索引 updatedAt（项目列表倒序用）。
 */
export class PlanMiniDatabase extends Dexie {
  projects!: Table<Project, string>;

  constructor(name: string = DB_NAME) {
    super(name);
    this.version(1).stores({
      projects: 'id, updatedAt',
    });
  }
}

export const db = new PlanMiniDatabase();
