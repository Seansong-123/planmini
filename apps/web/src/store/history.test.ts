import { describe, expect, it } from 'vitest';
import type { Project } from '@planmini/core';
import {
  canRedo,
  canUndo,
  emptyHistory,
  MAX_HISTORY,
  MERGE_WINDOW_MS,
  pushHistory,
  redoHistory,
  undoHistory,
} from './history';

function makeProject(name: string): Project {
  return {
    schemaVersion: 1,
    id: 'p_test',
    name,
    startDate: '2026-01-05',
    calendar: { workdays: [1, 2, 3, 4, 5], holidays: [], hoursPerDay: 8 },
    tasks: [],
    dependencies: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('history', () => {
  it('pushHistory 记录变更前快照并清空 redo 栈', () => {
    const before = makeProject('v1');
    const stacks = pushHistory(emptyHistory(), before, '改名', 1000);
    expect(stacks.undo).toHaveLength(1);
    expect(stacks.undo[0]?.project.name).toBe('v1');
    expect(stacks.redo).toHaveLength(0);
  });

  it('快照为深拷贝，后续修改不影响栈内数据', () => {
    const before = makeProject('v1');
    const stacks = pushHistory(emptyHistory(), before, '改名', 1000);
    before.name = '被修改';
    expect(stacks.undo[0]?.project.name).toBe('v1');
  });

  it('同 label 且间隔 ≤ 300ms 合并为一条', () => {
    let stacks = emptyHistory();
    stacks = pushHistory(stacks, makeProject('v1'), '拖动', 1000);
    stacks = pushHistory(stacks, makeProject('v2'), '拖动', 1000 + MERGE_WINDOW_MS);
    expect(stacks.undo).toHaveLength(1);
    expect(stacks.undo[0]?.at).toBe(1000 + MERGE_WINDOW_MS);
    // 合并后撤销应回到最初的 v1
    const result = undoHistory(stacks, makeProject('v2'));
    expect(result?.project.name).toBe('v1');
    expect(result?.stacks.undo).toHaveLength(0);
  });

  it('不同 label 不合并', () => {
    let stacks = emptyHistory();
    stacks = pushHistory(stacks, makeProject('v1'), '改名', 1000);
    stacks = pushHistory(stacks, makeProject('v2'), '改工期', 1100);
    expect(stacks.undo).toHaveLength(2);
  });

  it('同 label 超过 300ms 不合并', () => {
    let stacks = emptyHistory();
    stacks = pushHistory(stacks, makeProject('v1'), '拖动', 1000);
    stacks = pushHistory(stacks, makeProject('v2'), '拖动', 1000 + MERGE_WINDOW_MS + 1);
    expect(stacks.undo).toHaveLength(2);
  });

  it('undo/redo 对称往返', () => {
    let stacks = emptyHistory();
    stacks = pushHistory(stacks, makeProject('v1'), 'a', 1000);
    stacks = pushHistory(stacks, makeProject('v2'), 'b', 2000);
    const undo1 = undoHistory(stacks, makeProject('v3'));
    expect(undo1?.project.name).toBe('v2');
    expect(canUndo(undo1!.stacks)).toBe(true);
    expect(canRedo(undo1!.stacks)).toBe(true);
    const undo2 = undoHistory(undo1!.stacks, makeProject('v2'));
    expect(undo2?.project.name).toBe('v1');
    const redo1 = redoHistory(undo2!.stacks, makeProject('v1'));
    expect(redo1?.project.name).toBe('v2');
    const redo2 = redoHistory(redo1!.stacks, makeProject('v2'));
    expect(redo2?.project.name).toBe('v3');
    expect(redoHistory(redo2!.stacks, makeProject('v3'))).toBeNull();
  });

  it('undo/redo 返回的快照也是深拷贝', () => {
    const stacks = pushHistory(emptyHistory(), makeProject('v1'), 'a', 1000);
    const result = undoHistory(stacks, makeProject('v2'));
    result!.project.name = '篡改';
    expect(stacks.undo[0]?.project.name).toBe('v1');
  });

  it('新操作清空 redo 栈', () => {
    let stacks = emptyHistory();
    stacks = pushHistory(stacks, makeProject('v1'), 'a', 1000);
    const undone = undoHistory(stacks, makeProject('v2'))!;
    expect(canRedo(undone.stacks)).toBe(true);
    const again = pushHistory(undone.stacks, makeProject('v2'), 'b', 3000);
    expect(canRedo(again)).toBe(false);
  });

  it(`undo 栈上限 ${MAX_HISTORY} 步，超出丢弃最旧`, () => {
    let stacks = emptyHistory();
    for (let i = 0; i < MAX_HISTORY + 5; i++) {
      stacks = pushHistory(stacks, makeProject(`v${i}`), `step-${i}`, i * 10000);
    }
    expect(stacks.undo).toHaveLength(MAX_HISTORY);
    expect(stacks.undo[0]?.label).toBe(`step-5`);
    const last = stacks.undo[MAX_HISTORY - 1];
    expect(last?.label).toBe(`step-${MAX_HISTORY + 5 - 1}`);
  });

  it('空栈 undo/redo 返回 null', () => {
    const stacks = emptyHistory();
    expect(undoHistory(stacks, makeProject('v1'))).toBeNull();
    expect(redoHistory(stacks, makeProject('v1'))).toBeNull();
  });
});
