import { describe, expect, it } from 'vitest';
import type { Dependency } from '@planmini/core';
import { applyPredecessors } from './dependencyOps';
import {
  findDependencyCycle,
  formatPredecessorText,
  parsePredecessorText,
} from './predecessorText';
import { validateDuration, validateName, validateProgress } from './taskFieldValidation';

function dep(
  id: string,
  predecessorId: string,
  successorId: string,
  type: Dependency['type'] = 'FS',
  lag = 0,
): Dependency {
  return { id, predecessorId, successorId, type, lag };
}

describe('parsePredecessorText', () => {
  it('解析多条件依赖，默认 lag 为 0', () => {
    expect(parsePredecessorText('1FS+0; 2SS+1')).toEqual([
      { wbs: '1', type: 'FS', lag: 0 },
      { wbs: '2', type: 'SS', lag: 1 },
    ]);
  });

  it('解析负 lag 与省略 lag 的写法，大小写不敏感', () => {
    expect(parsePredecessorText('1.1ff-2; 3fs')).toEqual([
      { wbs: '1.1', type: 'FF', lag: -2 },
      { wbs: '3', type: 'FS', lag: 0 },
    ]);
  });

  it('空文本解析为空数组', () => {
    expect(parsePredecessorText('')).toEqual([]);
    expect(parsePredecessorText('   ')).toEqual([]);
  });

  it('语法非法返回 null：缺类型 / 非法类型 / 空段 / 非数字 lag', () => {
    expect(parsePredecessorText('1')).toBeNull();
    expect(parsePredecessorText('1XX')).toBeNull();
    expect(parsePredecessorText('1FS; ; 2SS')).toBeNull();
    expect(parsePredecessorText('1FS+x')).toBeNull();
    expect(parsePredecessorText('abcFS')).toBeNull();
  });
});

describe('D-83 用户场景复现（前置任务「输入不生效」确诊）', () => {
  it('确诊① 输入任务名称被解析拒绝——属校验正确拒绝（非 bug），提示改为教学式', () => {
    // 用户在文本框输入任务名称而非 WBS 编号语法 → 解析失败，属于「校验正确拒绝」；
    // 修复手段是错误提示教学化（见 applyPredecessors 教学文案测试与面板勾选入口）。
    expect(parsePredecessorText('奕派系统开发')).toBeNull();
    expect(parsePredecessorText('奕派 系统开发')).toBeNull();
    expect(parsePredecessorText('1.2 需求评审')).toBeNull();
  });

  it('确诊② 中文分号/全角符号是真 bug：语义正确却被整体拒绝 → 归一化容错', () => {
    // 中文输入法下「；」「＋」是高频输入，依赖语义无歧义，拒绝属解析层可用性缺陷。
    expect(parsePredecessorText('1FS+0；2SS+1')).toEqual([
      { wbs: '1', type: 'FS', lag: 0 },
      { wbs: '2', type: 'SS', lag: 1 },
    ]);
    expect(parsePredecessorText('1FS；2SS＋0；3ff－2')).toEqual([
      { wbs: '1', type: 'FS', lag: 0 },
      { wbs: '2', type: 'SS', lag: 0 },
      { wbs: '3', type: 'FF', lag: -2 },
    ]);
  });

  it('确诊③ 编号/类型/滞后间的内部空格是真 bug：忽略 token 内空白', () => {
    expect(parsePredecessorText('1FS + 0; 2 SS+1')).toEqual([
      { wbs: '1', type: 'FS', lag: 0 },
      { wbs: '2', type: 'SS', lag: 1 },
    ]);
    expect(parsePredecessorText('1.1 ff -2')).toEqual([{ wbs: '1.1', type: 'FF', lag: -2 }]);
  });

  it('确诊④ 引用不存在的编号属校验正确拒绝，报错文案教学式（两种出路）', () => {
    const result = applyPredecessors({
      taskId: 'c',
      parsed: [{ wbs: '99', type: 'FS', lag: 0 }],
      wbsToId: new Map([['1', 'a']]),
      summaryIds: new Set(),
      existingDependencies: [],
      newId: () => 'x',
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    // 教学式：指明「输入 WBS 编号语法」与「改用下拉勾选」两条出路
    expect(result.error).toContain('未找到编号 99');
    expect(result.error).toContain('1FS+0');
    expect(result.error).toContain('下拉勾选');
  });
});

describe('applyPredecessors', () => {
  const wbsToId = new Map([
    ['1', 'a'],
    ['2', 'b'],
    ['3', 'c'],
    ['9', 'z'],
  ]);

  it('合法文本写入：替换该任务全部前置依赖，其余依赖不变', () => {
    const existing = [
      dep('d1', 'a', 'b'), // b 的前置，不属于被编辑任务 c
      dep('d2', 'a', 'c'), // 将被替换
    ];
    const result = applyPredecessors({
      taskId: 'c',
      parsed: [
        { wbs: '2', type: 'SS', lag: 1 },
        { wbs: '1', type: 'FS', lag: 0 },
      ],
      wbsToId,
      summaryIds: new Set(),
      existingDependencies: existing,
      newId: () => 'new-dep',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.dependencies).toEqual([
      dep('d1', 'a', 'b'),
      dep('new-dep', 'b', 'c', 'SS', 1),
      dep('new-dep', 'a', 'c', 'FS', 0),
    ]);
  });

  it('找不到 WBS 编码时报教学式错误（D-83：语法出路 + 下拉勾选出路）', () => {
    const result = applyPredecessors({
      taskId: 'c',
      parsed: [{ wbs: '99', type: 'FS', lag: 0 }],
      wbsToId,
      summaryIds: new Set(),
      existingDependencies: [],
      newId: () => 'x',
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain('未找到编号 99');
    expect(result.error).toContain('1FS+0');
    expect(result.error).toContain('下拉勾选');
  });

  it('自依赖报错', () => {
    const result = applyPredecessors({
      taskId: 'c',
      parsed: [{ wbs: '3', type: 'FS', lag: 0 }],
      wbsToId,
      summaryIds: new Set(),
      existingDependencies: [],
      newId: () => 'x',
    });
    expect(result).toEqual({ ok: false, error: '依赖不能指向自己' });
  });

  it('指向摘要任务报错', () => {
    const result = applyPredecessors({
      taskId: 'c',
      parsed: [{ wbs: '1', type: 'FS', lag: 0 }],
      wbsToId,
      summaryIds: new Set(['a']),
      existingDependencies: [],
      newId: () => 'x',
    });
    expect(result).toEqual({ ok: false, error: '摘要任务不能设置依赖' });
  });

  it('重复依赖报错（同对任务只允许一条）', () => {
    const result = applyPredecessors({
      taskId: 'c',
      parsed: [
        { wbs: '1', type: 'FS', lag: 0 },
        { wbs: '1', type: 'SS', lag: 0 },
      ],
      wbsToId,
      summaryIds: new Set(),
      existingDependencies: [],
      newId: () => 'x',
    });
    expect(result).toEqual({ ok: false, error: '已存在依赖，请编辑原依赖' });
  });

  it('与既有前置依赖同一对时按「整体替换」语义合并，最终仅一条', () => {
    const result = applyPredecessors({
      taskId: 'c',
      parsed: [{ wbs: '2', type: 'FS', lag: 0 }],
      wbsToId,
      summaryIds: new Set(),
      existingDependencies: [dep('d1', 'b', 'c')],
      newId: () => 'x',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.dependencies).toHaveLength(1);
    expect(result.dependencies[0]).toEqual(dep('x', 'b', 'c'));
  });

  it('环依赖报错并显示环路径', () => {
    const result = applyPredecessors({
      taskId: 'c',
      parsed: [{ wbs: '2', type: 'FS', lag: 0 }], // c 依赖 b；既有 b 依赖 c → 环
      wbsToId,
      summaryIds: new Set(),
      existingDependencies: [dep('d1', 'c', 'b')],
      newId: () => 'x',
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain('不能形成环');
    expect(result.error).toContain('→');
  });
});

describe('findDependencyCycle', () => {
  it('无环返回 null', () => {
    expect(findDependencyCycle([dep('d1', 'a', 'b'), dep('d2', 'b', 'c')])).toBeNull();
  });

  it('检测两节点环', () => {
    const cycle = findDependencyCycle([dep('d1', 'a', 'b'), dep('d2', 'b', 'a')]);
    expect(cycle).not.toBeNull();
    expect(cycle?.[0]).toBe(cycle?.[cycle.length - 1]);
  });
});

describe('formatPredecessorText', () => {
  it('多条依赖按顺序拼接，lag 为 0 也显式输出', () => {
    const text = formatPredecessorText(
      'm',
      [dep('d1', 'a', 'm', 'FS', 0), dep('d2', 'b', 'm', 'SS', 1)],
      new Map([
        ['a', '1'],
        ['b', '2'],
      ]),
    );
    expect(text).toBe('1FS+0; 2SS+1');
  });

  it('D-83 回归：负滞后输出 `1SS-1`（原实现输出 1SS+-1 无法回读）', () => {
    const text = formatPredecessorText('m', [dep('d1', 'a', 'm', 'SS', -1)], new Map([['a', '1']]));
    expect(text).toBe('1SS-1');
    // 显示文本必须能被解析回读（单元格显示 → 再编辑 round-trip）
    expect(parsePredecessorText(text)).toEqual([{ wbs: '1', type: 'SS', lag: -1 }]);
  });
});

describe('字段校验', () => {
  it('名称空白自动填「新任务」', () => {
    expect(validateName('  ')).toEqual({ ok: true, value: '新任务' });
    expect(validateName(' 需求分析 ')).toEqual({ ok: true, value: '需求分析' });
  });

  it('工期整数 0–3650，里程碑必须 0', () => {
    expect(validateDuration('5', false)).toEqual({ ok: true, value: 5 });
    expect(validateDuration('0', false)).toEqual({ ok: true, value: 0 });
    expect(validateDuration('3650', false)).toEqual({ ok: true, value: 3650 });
    expect(validateDuration('3651', false).ok).toBe(false);
    expect(validateDuration('-1', false).ok).toBe(false);
    expect(validateDuration('2.5', false).ok).toBe(false);
    expect(validateDuration('abc', false).ok).toBe(false);
    expect(validateDuration('', false).ok).toBe(false);
    expect(validateDuration('3', true).ok).toBe(false);
    expect(validateDuration('0', true)).toEqual({ ok: true, value: 0 });
  });

  it('进度整数 0–100', () => {
    expect(validateProgress('100')).toEqual({ ok: true, value: 100 });
    expect(validateProgress('0')).toEqual({ ok: true, value: 0 });
    expect(validateProgress('101').ok).toBe(false);
    expect(validateProgress('-5').ok).toBe(false);
    expect(validateProgress('12%').ok).toBe(false);
    expect(validateProgress('').ok).toBe(false);
  });
});
