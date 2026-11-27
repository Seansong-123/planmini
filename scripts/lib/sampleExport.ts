/**
 * 样例项目导出 Excel（M8-3 交付物）：把 fixtures/sample-project.json（官网改版项目）
 * 经 core schedule + exporter 生成标准导出 .xlsx，落盘 docs/samples/。
 * 供 build-release 打包与文档演示使用；文件名与浏览器导出一致
 * （{项目名}_项目计划_{YYYYMMDD}.xlsx）。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { schedule, type Project } from '@planmini/core';
import { exportProjectToExcel } from '@planmini/exporter';

const ROOT = join(import.meta.dirname, '..', '..');
const FIXTURE_PATH = join(ROOT, 'fixtures', 'sample-project.json');
const SAMPLES_DIR = join(ROOT, 'docs', 'samples');

function yyyymmdd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

/** 与浏览器导出同构的文件名（项目名固定来自样例 fixture：官网改版项目） */
export function sampleExportFileName(date: Date = new Date()): string {
  return `官网改版项目_项目计划_${yyyymmdd(date)}.xlsx`;
}

/** 最小结构守卫：schemaVersion 1 + tasks/dependencies 数组后按 Project 处理 */
function toProject(raw: unknown): Project {
  if (
    typeof raw !== 'object' ||
    raw === null ||
    (raw as Record<string, unknown>)['schemaVersion'] !== 1 ||
    !Array.isArray((raw as Record<string, unknown>)['tasks']) ||
    !Array.isArray((raw as Record<string, unknown>)['dependencies'])
  ) {
    throw new Error('sample-project.json 不是 schemaVersion 1 的项目文件');
  }
  return raw as Project;
}

/** 生成样例项目标准导出（真实日期单元格）字节流 */
export async function buildSampleExport(): Promise<Uint8Array> {
  const project = toProject(JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as unknown);
  const result = schedule(project);
  if (!result.ok) {
    throw new Error(`样例排期失败：${result.errors.map((e) => e.message).join('; ')}`);
  }
  return exportProjectToExcel(project, result);
}

/** docs/samples 缺当天样例导出时现场生成；返回文件名（已存在则跳过，保证可重复打包） */
export async function ensureSampleExport(now: Date = new Date()): Promise<string> {
  const fileName = sampleExportFileName(now);
  const target = join(SAMPLES_DIR, fileName);
  if (!existsSync(target)) {
    mkdirSync(SAMPLES_DIR, { recursive: true });
    writeFileSync(target, await buildSampleExport());
    console.info(`已生成样例导出：docs/samples/${fileName}`);
  } else {
    console.info(`样例导出已存在：docs/samples/${fileName}`);
  }
  return fileName;
}
