/**
 * 性能测试（主文档 4.10）：1,000 任务 / 5,000 依赖排期 < 200ms（CI 宽松阈值）。
 * fixture 用确定性伪随机生成，保证可复现。
 */
import { describe, expect, it } from 'vitest';
import { schedule } from './schedule';
import { makeDep, makeProject, makeTask } from './testing';
import type { Dependency, Project, Task } from './types';

/** 线性同余伪随机（确定性） */
function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 48271) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function buildLargeProject(): Project {
  const tasks: Task[] = [];
  const leafIds: string[] = [];
  const SUMMARY_COUNT = 100;
  const LEAVES_PER_SUMMARY = 9; // 100 × 9 = 900 叶子 + 100 摘要 = 1000 任务
  let leafSeq = 0;
  for (let s = 0; s < SUMMARY_COUNT; s++) {
    const summaryId = `s${s}`;
    tasks.push(makeTask({ id: summaryId, order: s, name: `摘要 ${s}` }));
    for (let i = 0; i < LEAVES_PER_SUMMARY; i++) {
      const id = `t${s}_${i}`;
      tasks.push(
        makeTask({
          id,
          parentId: summaryId,
          order: i,
          duration: 1 + (leafSeq % 5),
          progress: (leafSeq * 7) % 101,
        }),
      );
      leafIds.push(id);
      leafSeq++;
    }
  }

  const dependencies: Dependency[] = [];
  const usedPairs = new Set<string>();
  // 主链：999 条 FS 依赖串起全部叶子
  for (let i = 0; i < leafIds.length - 1; i++) {
    const from = leafIds[i] ?? '';
    const to = leafIds[i + 1] ?? '';
    dependencies.push(makeDep({ id: `d${i}`, predecessorId: from, successorId: to }));
    usedPairs.add(`${from}->${to}`);
  }
  // 随机前向依赖补足到 5000 条（不会成环）
  const random = createRandom(20261127);
  let extra = 0;
  while (dependencies.length < 5000) {
    const i = Math.floor(random() * leafIds.length);
    const j = Math.floor(random() * leafIds.length);
    const from = leafIds[i] ?? '';
    const to = leafIds[j] ?? '';
    if (j <= i + 1 || usedPairs.has(`${from}->${to}`)) continue;
    usedPairs.add(`${from}->${to}`);
    dependencies.push(makeDep({ id: `dx${extra++}`, predecessorId: from, successorId: to }));
  }
  return makeProject(tasks, dependencies, { id: 'p_perf', name: '千任务性能项目' });
}

describe('调度性能', () => {
  const project = buildLargeProject();

  it('生成器产出 1000 任务 / 5000 依赖', () => {
    expect(project.tasks).toHaveLength(1000);
    expect(project.dependencies).toHaveLength(5000);
  });

  it('1,000 任务 / 5,000 依赖排期 < 200ms（3 次取最优，抗机器负载毛刺）', () => {
    // 预热一次，排除 JIT 与映射开销对计时的干扰
    const warmup = schedule(project);
    expect(warmup.ok).toBe(true);

    const timings: number[] = [];
    for (let run = 0; run < 3; run++) {
      const startedAt = performance.now();
      const result = schedule(project);
      timings.push(performance.now() - startedAt);
      expect(result.ok).toBe(true);
      expect(result.tasks).toHaveLength(1000);
    }
    const bestMs = Math.min(...timings);
    expect(bestMs).toBeLessThan(200);
    // 输出实际耗时，便于回归对比（no-console 未启用，测试内允许）
    console.info(
      `[perf] schedule(1000 tasks / 5000 deps) best=${bestMs.toFixed(1)}ms all=[${timings
        .map((t) => t.toFixed(1))
        .join(', ')}]ms`,
    );
  });
});
