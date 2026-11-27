/**
 * M7-1 演示样例 fixture 测试（主文档 18.1 附录 A）。
 * 样例：官网改版项目，开始 2026-01-05，日历 5×8 无节假日；
 * 20 个数据行 = 5 摘要 + 14 任务 + 1 里程碑，覆盖 FS/SS 与进度不一。
 * 行按附录 A 顺序录入，WBS 由调度引擎重算（附录表内 2.3/2.4 编号跳缺按
 * 连续顺序规范化，见 DECISIONS D-56）。
 */
import { describe, expect, it } from 'vitest';
import sampleProjectJson from '../../../fixtures/sample-project.json';
import { schedule } from './schedule';
import { validateProject } from './validation';
import type { ISODate, Project } from './types';

const sample = sampleProjectJson as unknown as Project;

/** 附录 A 的行序对应的 WBS 编码（由调度引擎重算） */
const EXPECTED_WBS: string[] = [
  '1',
  '1.1',
  '1.2',
  '2',
  '2.1',
  '2.2',
  '2.3',
  '3',
  '3.1',
  '3.2',
  '3.3',
  '4',
  '4.1',
  '4.2',
  '4.3',
  '4.4',
  '4.5',
  '5',
  '5.1',
  '5.2',
];

/** 附录 A 叶子任务的期望开始/完成（按 5×8 从 2026-01-05 正推） */
const EXPECTED_DATES: Record<string, [ISODate, ISODate]> = {
  's1-t1': ['2026-01-05', '2026-01-07'], // 项目立项 3d
  's1-t2': ['2026-01-08', '2026-01-08'], // 启动会 1d
  's2-t1': ['2026-01-09', '2026-01-15'], // 用户访谈 5d
  's2-t2': ['2026-01-16', '2026-01-21'], // 需求规格 4d
  's2-t3': ['2026-01-22', '2026-01-29'], // UI 设计 6d
  's3-t1': ['2026-01-30', '2026-02-12'], // 前端开发 10d
  's3-t2': ['2026-01-30', '2026-02-16'], // 后端开发 12d
  's3-t3': ['2026-02-17', '2026-02-23'], // 接口联调 5d（双 FS 取最晚）
  's4-t1': ['2026-02-24', '2026-03-02'], // 功能测试 5d
  's4-t2': ['2026-02-26', '2026-03-02'], // 性能测试 3d（SS+2）
  's4-t3': ['2026-03-03', '2026-03-06'], // 缺陷修复 4d
  's4-t4': ['2026-03-09', '2026-03-09'], // 上线评审 1d（双 FS 取最晚）
  's4-t5': ['2026-03-10', '2026-03-10'], // 上线里程碑
  's5-t1': ['2026-02-20', '2026-02-25'], // 用户手册 4d（SS+3）
  's5-t2': ['2026-02-26', '2026-02-27'], // 用户培训 2d
};

/** 附录 A 摘要行的期望跨度 = 子任务跨度 */
const EXPECTED_SUMMARY_DATES: Record<string, [ISODate, ISODate]> = {
  s1: ['2026-01-05', '2026-01-08'],
  s2: ['2026-01-09', '2026-01-29'],
  s3: ['2026-01-30', '2026-02-23'],
  s4: ['2026-02-24', '2026-03-10'],
  s5: ['2026-02-20', '2026-02-27'],
};

/** 附录 A 进度列（摘要行进度由子任务加权，单列叶子断言） */
const EXPECTED_PROGRESS: Record<string, number> = {
  's1-t1': 100,
  's1-t2': 100,
  's2-t1': 80,
  's2-t2': 40,
  's2-t3': 20,
  's3-t1': 0,
};

/** 附录 A 负责人列 */
const EXPECTED_OWNER: Record<string, string> = {
  's1-t1': '张三',
  's1-t2': '张三',
  's2-t1': '李四',
  's2-t2': '李四',
  's2-t3': '王五',
  's3-t1': '赵六',
  's3-t2': '钱七',
  's3-t3': '赵六',
  's4-t1': '孙八',
  's4-t2': '孙八',
  's4-t3': '赵六',
  's4-t4': '张三',
  's4-t5': '张三',
  's5-t1': '李四',
  's5-t2': '李四',
};

describe('M7-1 演示样例（主文档 18.1 附录 A）', () => {
  it('fixture 本身通过项目校验', () => {
    const result = validateProject(sample);
    expect(result.ok).toBe(true);
  });

  it('20 个数据行 = 5 摘要 + 14 任务 + 1 里程碑，WBS 按行序重算', () => {
    const result = schedule(sample);
    expect(result.ok).toBe(true);
    expect(sample.tasks).toHaveLength(20);
    expect(result.tasks.map((task) => task.wbs)).toEqual(EXPECTED_WBS);
    const summaries = result.tasks.filter((task) => task.isSummary);
    const milestones = result.tasks.filter((task) => task.type === 'milestone');
    expect(summaries.map((task) => task.id)).toEqual(['s1', 's2', 's3', 's4', 's5']);
    expect(milestones.map((task) => task.id)).toEqual(['s4-t5']);
    expect(result.tasks.length - summaries.length - milestones.length).toBe(14);
  });

  it('16 条依赖：14 FS + 2 SS（无 FF/SF，附录 A 说明 FF/SF 由单测矩阵覆盖）', () => {
    expect(sample.dependencies).toHaveLength(16);
    const counts = { FS: 0, SS: 0, FF: 0, SF: 0 };
    for (const dep of sample.dependencies) counts[dep.type] += 1;
    expect(counts).toEqual({ FS: 14, SS: 2, FF: 0, SF: 0 });
    // 附录 A 关键语义：性能测试 SS+2 挂功能测试、用户手册 SS+3 挂接口联调
    const byPair = (from: string, to: string): boolean =>
      sample.dependencies.some((dep) => dep.predecessorId === from && dep.successorId === to);
    expect(byPair('s4-t1', 's4-t2')).toBe(true);
    expect(byPair('s3-t3', 's5-t1')).toBe(true);
  });

  it('叶子任务日期逐行与正推结果一致', () => {
    const result = schedule(sample);
    expect(result.ok).toBe(true);
    for (const [id, [start, finish]] of Object.entries(EXPECTED_DATES)) {
      const task = result.byId[id];
      expect(task, `任务 ${id} 存在`).toBeDefined();
      expect(task?.start, `${id} 开始`).toBe(start);
      expect(task?.finish, `${id} 完成`).toBe(finish);
    }
  });

  it('摘要行跨度 = 子任务跨度，项目完成 2026-03-10', () => {
    const result = schedule(sample);
    expect(result.projectStart).toBe('2026-01-05');
    expect(result.projectFinish).toBe('2026-03-10');
    for (const [id, [start, finish]] of Object.entries(EXPECTED_SUMMARY_DATES)) {
      expect(result.byId[id]?.start, `${id} 摘要开始`).toBe(start);
      expect(result.byId[id]?.finish, `${id} 摘要完成`).toBe(finish);
    }
  });

  it('进度与负责人列与附录 A 一致', () => {
    for (const [id, progress] of Object.entries(EXPECTED_PROGRESS)) {
      expect(sample.tasks.find((task) => task.id === id)?.progress, `${id} 进度`).toBe(progress);
    }
    for (const [id, owner] of Object.entries(EXPECTED_OWNER)) {
      expect(sample.tasks.find((task) => task.id === id)?.owner, `${id} 负责人`).toBe(owner);
    }
    // 摘要行进度加权：项目启动（两个 100% 子任务）= 100
    const result = schedule(sample);
    expect(result.byId['s1']?.progress).toBe(100);
  });
});
