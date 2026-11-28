import { describe, expect, it } from 'vitest';
import { parseTemplateData, TemplateSchemaError } from './templateSchema';

function makeValidTemplate(): Record<string, unknown> {
  return {
    tasks: [
      {
        id: 'a',
        parentId: null,
        order: 0,
        name: '任务A',
        type: 'task',
        duration: 2,
        constraint: { type: 'ASAP' },
        progress: 0,
        owner: '研发',
        notes: '',
      },
      {
        id: 'b',
        parentId: null,
        order: 1,
        name: '里程碑B',
        type: 'milestone',
        duration: 0,
        constraint: { type: 'ASAP' },
        progress: 0,
        owner: '项目经理',
        notes: '',
      },
    ],
    dependencies: [{ id: 'd1', predecessorId: 'a', successorId: 'b', type: 'FS', lag: 0 }],
  };
}

describe('parseTemplateData', () => {
  it('合法最小模板通过守卫并输出类型化数据', () => {
    const data = parseTemplateData(makeValidTemplate());
    expect(data.tasks).toHaveLength(2);
    expect(data.tasks[0]?.constraint).toEqual({ type: 'ASAP' });
    expect(data.dependencies[0]?.type).toBe('FS');
  });

  it('依赖引用模板外的任务时抛错', () => {
    const data = makeValidTemplate();
    (data['dependencies'] as Record<string, unknown>[])[0] = {
      id: 'd1',
      predecessorId: 'missing',
      successorId: 'b',
      type: 'FS',
      lag: 0,
    };
    expect(() => parseTemplateData(data)).toThrow(TemplateSchemaError);
    expect(() => parseTemplateData(data)).toThrow(/missing/);
  });

  it('依赖连接摘要任务时抛错', () => {
    const data = {
      tasks: [
        {
          id: 's',
          parentId: null,
          order: 0,
          name: '摘要',
          type: 'task',
          duration: 0,
          constraint: { type: 'ASAP' },
          progress: 0,
          owner: '',
          notes: '',
        },
        {
          id: 's1',
          parentId: 's',
          order: 0,
          name: '子任务',
          type: 'task',
          duration: 1,
          constraint: { type: 'ASAP' },
          progress: 0,
          owner: '研发',
          notes: '',
        },
      ],
      dependencies: [{ id: 'd1', predecessorId: 's', successorId: 's1', type: 'FS', lag: 0 }],
    };
    expect(() => parseTemplateData(data)).toThrow(TemplateSchemaError);
    expect(() => parseTemplateData(data)).toThrow(/摘要|不存在/);
  });

  it('progress 非 0 时抛错', () => {
    const data = makeValidTemplate();
    (data['tasks'] as Record<string, unknown>[])[0]!['progress'] = 50;
    expect(() => parseTemplateData(data)).toThrow(/progress/);
  });

  it('非 ASAP 约束或带日期的 ASAP 约束抛错', () => {
    const data = makeValidTemplate();
    (data['tasks'] as Record<string, unknown>[])[0]!['constraint'] = { type: 'SNET' };
    expect(() => parseTemplateData(data)).toThrow(TemplateSchemaError);

    const data2 = makeValidTemplate();
    (data2['tasks'] as Record<string, unknown>[])[0]!['constraint'] = {
      type: 'ASAP',
      date: '2026-01-01',
    };
    expect(() => parseTemplateData(data2)).toThrow(TemplateSchemaError);
  });

  it('携带 flagged 或 collapsed 字段时抛错', () => {
    const data = makeValidTemplate();
    (data['tasks'] as Record<string, unknown>[])[0]!['flagged'] = true;
    expect(() => parseTemplateData(data)).toThrow(TemplateSchemaError);

    const data2 = makeValidTemplate();
    (data2['tasks'] as Record<string, unknown>[])[0]!['collapsed'] = true;
    expect(() => parseTemplateData(data2)).toThrow(TemplateSchemaError);
  });

  it('任务 id 重复时抛错', () => {
    const data = makeValidTemplate();
    const tasks = data['tasks'] as Record<string, unknown>[];
    tasks[1]!['id'] = 'a';
    expect(() => parseTemplateData(data)).toThrow(/重复/);
  });

  it('父链成环时抛错', () => {
    const data = {
      tasks: [
        {
          id: 'a',
          parentId: 'b',
          order: 0,
          name: 'A',
          type: 'task',
          duration: 0,
          constraint: { type: 'ASAP' },
          progress: 0,
          owner: '',
          notes: '',
        },
        {
          id: 'b',
          parentId: 'a',
          order: 0,
          name: 'B',
          type: 'task',
          duration: 0,
          constraint: { type: 'ASAP' },
          progress: 0,
          owner: '',
          notes: '',
        },
      ],
      dependencies: [],
    };
    expect(() => parseTemplateData(data)).toThrow(/成环/);
  });

  it('同父下 order 不连续时抛错', () => {
    const data = makeValidTemplate();
    (data['tasks'] as Record<string, unknown>[])[1]!['order'] = 5;
    expect(() => parseTemplateData(data)).toThrow(/order/);
  });

  it('里程碑工期非 0 或叶子任务工期为 0 时抛错', () => {
    const data = makeValidTemplate();
    (data['tasks'] as Record<string, unknown>[])[1]!['duration'] = 2;
    expect(() => parseTemplateData(data)).toThrow(TemplateSchemaError);

    const data2 = makeValidTemplate();
    (data2['tasks'] as Record<string, unknown>[])[0]!['duration'] = 0;
    expect(() => parseTemplateData(data2)).toThrow(TemplateSchemaError);
  });

  it('依赖自环时抛错', () => {
    const data = makeValidTemplate();
    (data['dependencies'] as Record<string, unknown>[])[0] = {
      id: 'd1',
      predecessorId: 'a',
      successorId: 'a',
      type: 'FS',
      lag: 0,
    };
    expect(() => parseTemplateData(data)).toThrow(/自环/);
  });

  it('缺少 tasks 或 dependencies 数组时抛错', () => {
    expect(() => parseTemplateData({ tasks: [] })).toThrow(TemplateSchemaError);
    expect(() => parseTemplateData({ dependencies: [] })).toThrow(TemplateSchemaError);
    expect(() => parseTemplateData({ tasks: [], dependencies: [] })).toThrow(/不能为空/);
  });
});
