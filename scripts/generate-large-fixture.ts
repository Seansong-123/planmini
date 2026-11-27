/**
 * 生成 1,000 任务性能 fixture：fixtures/large-project-1000.json（主文档 12.8 M7-3）。
 *
 * 结构：100 个组（每组 1 个摘要 + 9 个叶子任务，叶子各 1 个工作日），
 * 组内叶子 FS 链式依赖；组的起始日按工作日交错（第 i 组从第 5i 个工作日起），
 * 项目跨度约 2 年。运行：node scripts/generate-large-fixture.ts（Node ≥23 原生跑 TS）。
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

interface SeedTask {
  id: string;
  parentId: string | null;
  order: number;
  name: string;
  type: 'task' | 'milestone';
  duration: number;
  constraint: { type: 'ASAP' };
  progress: number;
  owner: string;
  notes: string;
}

interface SeedDependency {
  id: string;
  predecessorId: string;
  successorId: string;
  type: 'FS';
  lag: number;
}

const GROUPS = 100;
const LEAVES_PER_GROUP = 9;
const GROUP_STAGGER_WORKDAYS = 5;
const NOW = '2026-11-28T00:00:00.000Z';

function isWorkingDay(date: Date): boolean {
  const day = date.getDay();
  return day >= 1 && day <= 5;
}

/** 从 2026-01-05（周一）起的第 n 个工作日（0 起） */
function nthWorkingDate(n: number): Date {
  const date = new Date(2026, 0, 5, 12);
  let count = 0;
  while (count < n) {
    date.setDate(date.getDate() + 1);
    if (isWorkingDay(date)) count++;
  }
  return date;
}

function iso(date: Date): string {
  const pad = (v: number): string => String(v).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function buildProject(): {
  tasks: SeedTask[];
  dependencies: SeedDependency[];
  lastFinish: string;
} {
  const tasks: SeedTask[] = [];
  const dependencies: SeedDependency[] = [];
  let depIndex = 0;
  let lastFinish = '2026-01-05';

  for (let g = 0; g < GROUPS; g++) {
    const groupId = `g${g + 1}`;
    const groupStart = iso(nthWorkingDate(g * GROUP_STAGGER_WORKDAYS));
    tasks.push({
      id: groupId,
      parentId: null,
      order: g,
      name: `阶段组 ${g + 1}`,
      type: 'task',
      duration: 0,
      constraint: { type: 'ASAP' },
      progress: 0,
      owner: '',
      notes: '',
    });
    let previousLeafId: string | null = null;
    for (let j = 0; j < LEAVES_PER_GROUP; j++) {
      const leafId = `${groupId}-t${j + 1}`;
      tasks.push({
        id: leafId,
        parentId: groupId,
        order: j,
        name: `任务 ${g + 1}.${j + 1}`,
        type: 'task',
        duration: 1,
        constraint: { type: 'ASAP' },
        progress: 0,
        owner: '',
        notes: '',
      });
      if (previousLeafId) {
        dependencies.push({
          id: `d${depIndex++}`,
          predecessorId: previousLeafId,
          successorId: leafId,
          type: 'FS',
          lag: 0,
        });
      }
      previousLeafId = leafId;
    }
    lastFinish = iso(nthWorkingDate(g * GROUP_STAGGER_WORKDAYS + LEAVES_PER_GROUP - 1));
  }
  return { tasks, dependencies, lastFinish };
}

const { tasks, dependencies, lastFinish } = buildProject();
const fixture = {
  schemaVersion: 1 as const,
  id: 'p_large_1000',
  name: '大型项目（1,000 任务性能基准）',
  startDate: '2026-01-05',
  calendar: {
    workdays: [1, 2, 3, 4, 5],
    holidays: [
      '2026-01-01',
      '2026-02-16',
      '2026-02-17',
      '2026-04-06',
      '2026-05-01',
      '2026-10-01',
      '2027-01-01',
      '2027-02-08',
      '2027-05-03',
      '2027-10-04',
    ],
    hoursPerDay: 8,
  },
  tasks,
  dependencies,
  createdAt: NOW,
  updatedAt: NOW,
};

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
mkdirSync(outDir, { recursive: true });
const outPath = join(outDir, 'large-project-1000.json');
writeFileSync(outPath, `${JSON.stringify(fixture, null, 2)}\n`, 'utf8');
console.log(`已生成 ${outPath}：任务 ${tasks.length}，依赖 ${dependencies.length}，末组完成 ${lastFinish}`);
