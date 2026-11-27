/**
 * 通过浏览器原始 IndexedDB 把项目记录写入 PlanMini 数据库（M7-1 种子 / M7-3 性能脚本共用）。
 *
 * 前提：页面已访问过项目列表页，Dexie 已按 schema `projects: 'id, updatedAt'`
 * （apps/web/src/db/database.ts，DB_NAME='planmini'）建好库与表。
 * 这里只对既有 store 做 put，不自行建库，避免复刻 Dexie 版本映射（version 1 → IDB v10）。
 */
import type { Page } from '@playwright/test';

/** 与 apps/web/src/db/database.ts 保持一致的数据库名 */
export const PLANMINI_DB_NAME = 'planmini';

/** 种子记录最小结构（与 packages/core Project 一致的持久化形状） */
export interface SeedProjectRecord {
  schemaVersion: 1;
  id: string;
  name: string;
  startDate: string;
  calendar: { workdays: number[]; holidays: string[]; hoursPerDay: number };
  tasks: Array<Record<string, unknown>>;
  dependencies: Array<Record<string, unknown>>;
  createdAt: string;
  updatedAt: string;
}

/**
 * 把项目记录写入浏览器 IndexedDB（等价 projectRepository 的 put，不刷新 updatedAt）。
 */
export async function seedProjectViaIdb(page: Page, project: SeedProjectRecord): Promise<void> {
  await page.evaluate(
    ({ dbName, record }) =>
      new Promise<void>((resolve, reject) => {
        const openRequest = indexedDB.open(dbName);
        openRequest.onerror = () => reject(openRequest.error ?? new Error('打开 IndexedDB 失败'));
        openRequest.onsuccess = () => {
          const database = openRequest.result;
          try {
            const tx = database.transaction('projects', 'readwrite');
            tx.objectStore('projects').put(record);
            tx.oncomplete = () => {
              database.close();
              resolve();
            };
            tx.onerror = () => {
              database.close();
              reject(tx.error ?? new Error('写入 projects 失败'));
            };
            tx.onabort = () => {
              database.close();
              reject(tx.error ?? new Error('写入事务中止'));
            };
          } catch (error) {
            database.close();
            reject(error instanceof Error ? error : new Error('写入异常'));
          }
        };
      }),
    { dbName: PLANMINI_DB_NAME, record: project as unknown as Record<string, unknown> },
  );
}
