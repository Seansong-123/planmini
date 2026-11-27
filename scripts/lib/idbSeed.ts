/**
 * 通过浏览器原始 IndexedDB 把项目记录写入 PlanMini 数据库（M7-1 种子 / M7-3 性能脚本共用）。
 *
 * 两种模式：
 * - putIntoExisting：页面已访问过项目列表页，Dexie 已建库建表，直接 put；
 * - createThenPut：全新 context 冷注入——按 Dexie 的版本映射（version 1 → IDB v10）
 *   自建 schema（store projects：keyPath id + index updatedAt，与
 *   apps/web/src/db/database.ts 一致），性能基准用它在访问应用前完成种子。
 */
import type { Page } from '@playwright/test';

/** 与 apps/web/src/db/database.ts 保持一致的数据库名 */
export const PLANMINI_DB_NAME = 'planmini';

/** Dexie version(1) 对应的 IndexedDB 版本号（Dexie 内部 ×10） */
export const PLANMINI_IDB_VERSION = 10;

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
 * 适用已访问过应用、Dexie 已建库的页面。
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

/**
 * 冷注入：全新 context 里按 Dexie 的 schema 自建库并写入项目记录，
 * 用于性能基准「首屏加载」——种子发生在任何应用页面被访问之前，保证冷缓存。
 */
export async function seedProjectCold(page: Page, project: SeedProjectRecord): Promise<void> {
  await page.evaluate(
    ({ dbName, dbVersion, record }) =>
      new Promise<void>((resolve, reject) => {
        const openRequest = indexedDB.open(dbName, dbVersion);
        openRequest.onerror = () => reject(openRequest.error ?? new Error('打开 IndexedDB 失败'));
        openRequest.onblocked = () => reject(new Error('建库被阻塞'));
        openRequest.onupgradeneeded = () => {
          const database = openRequest.result;
          if (!database.objectStoreNames.contains('projects')) {
            const store = database.createObjectStore('projects', { keyPath: 'id' });
            store.createIndex('updatedAt', 'updatedAt');
          }
        };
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
              reject(tx.error ?? new Error('冷注入写入失败'));
            };
          } catch (error) {
            database.close();
            reject(error instanceof Error ? error : new Error('冷注入异常'));
          }
        };
      }),
    {
      dbName: PLANMINI_DB_NAME,
      dbVersion: PLANMINI_IDB_VERSION,
      record: project as unknown as Record<string, unknown>,
    },
  );
}
