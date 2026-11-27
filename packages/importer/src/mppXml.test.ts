import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseMppXml } from './mppXml';

const FIXTURE_XML = readFileSync(join(__dirname, '../fixtures/sample-project.xml'), 'utf-8');

describe('parseMppXml（样例 fixture：10 任务/3 级 WBS/四类依赖/里程碑/约束/lag）', () => {
  const result = parseMppXml(FIXTURE_XML);

  it('解析出项目名、开始日期与 10 个任务', () => {
    expect(result.ok).toBe(true);
    expect(result.projectName).toBe('样例 XML 项目');
    expect(result.startDate).toBe('2026-01-05');
    expect(result.tasks).toHaveLength(10);
    expect(result.errors).toHaveLength(0);
  });

  it('OutlineLevel 重建父子关系：三级 WBS 正确', () => {
    const byName = new Map(result.tasks.map((task) => [task.name, task]));
    const phase1 = byName.get('阶段一');
    const requirement = byName.get('需求分析');
    const frontend = byName.get('前端开发');
    expect(requirement?.parentId).toBe(phase1?.sourceKey);
    expect(frontend?.parentId).toBe(byName.get('开发')?.sourceKey);
    expect(byName.get('文档归档')?.parentId).toBeNull();
    expect(frontend?.parentId).not.toBeNull();
  });

  it('里程碑识别：工期强制 0，全项目仅 1 个里程碑', () => {
    const milestones = result.tasks.filter((task) => task.type === 'milestone');
    expect(milestones).toHaveLength(1);
    expect(milestones[0]?.name).toBe('需求冻结（里程碑）');
    expect(milestones[0]?.duration).toBe(0);
  });

  it('工期折算：PT24H→3 工作日、PT16H→2、PT8H→1', () => {
    const byName = new Map(result.tasks.map((task) => [task.name, task]));
    expect(byName.get('需求分析')?.duration).toBe(3);
    expect(byName.get('方案设计')?.duration).toBe(2);
    expect(byName.get('前端开发')?.duration).toBe(2);
    expect(byName.get('集成测试')?.duration).toBe(3);
    expect(byName.get('文档归档')?.duration).toBe(1);
  });

  it('依赖映射：FS/SS/FF/SF 四类齐全，lag 4800（十分之一分钟）→ 1 工作日', () => {
    expect(result.dependencies).toHaveLength(5);
    const bySuccessor = new Map(result.dependencies.map((dep) => [dep.successorKey, dep]));
    expect(bySuccessor.get('3')).toMatchObject({ predecessorKey: '2', type: 'FS', lag: 1 });
    expect(bySuccessor.get('4')).toMatchObject({ predecessorKey: '3', type: 'FS', lag: 0 });
    expect(bySuccessor.get('8')).toMatchObject({ predecessorKey: '2', type: 'SS', lag: 0 });
    expect(bySuccessor.get('9')).toMatchObject({ predecessorKey: '8', type: 'FF', lag: 0 });
    expect(bySuccessor.get('10')).toMatchObject({ predecessorKey: '7', type: 'SF', lag: 0 });
  });

  it('约束映射：SNET 与 MSO 带日期，无映射警告', () => {
    const byName = new Map(result.tasks.map((task) => [task.name, task]));
    expect(byName.get('方案设计')?.constraint).toEqual({ type: 'SNET', date: '2026-01-08' });
    expect(byName.get('文档归档')?.constraint).toEqual({ type: 'MSO', date: '2026-01-26' });
    const mapped = result.warnings.filter((w) => w.code === 'CONSTRAINT_MAPPED');
    expect(mapped).toHaveLength(0);
  });

  it('进度与原始日期进入差异报告数据', () => {
    const byName = new Map(result.tasks.map((task) => [task.name, task]));
    expect(byName.get('需求分析')?.progress).toBe(50);
    expect(byName.get('需求分析')?.importedStart).toBe('2026-01-05');
    expect(byName.get('需求分析')?.importedFinish).toBe('2026-01-07');
  });

  it('日历映射：周一至周五工作日，例外日期进入节假日', () => {
    expect(result.calendar?.workdays).toEqual([1, 2, 3, 4, 5]);
    expect(result.calendar?.holidays).toEqual(['2026-01-19']);
  });

  it('摘要任务工期被忽略并记录警告；未导入字段列入报告', () => {
    const summaryWarnings = result.warnings.filter((w) => w.code === 'SUMMARY_IGNORED');
    expect(summaryWarnings.length).toBeGreaterThanOrEqual(2);
    const byName = new Map(result.tasks.map((task) => [task.name, task]));
    expect(byName.get('阶段一')?.duration).toBe(0);
    expect(result.ignored.length).toBeGreaterThan(0);
  });
});

describe('parseMppXml 异常与降级', () => {
  it('损坏 XML 返回 FILE_CORRUPT', () => {
    const result = parseMppXml('<Project><Name>broken');
    expect(result.ok).toBe(false);
    expect(result.errors[0]?.code).toBe('FILE_CORRUPT');
  });

  it('非 Project 根节点返回 FILE_CORRUPT', () => {
    const result = parseMppXml('<?xml version="1.0"?><foo><bar/></foo>');
    expect(result.ok).toBe(false);
    expect(result.errors[0]?.message).toContain('MS Project XML');
  });

  it('工期不能整除时四舍五入并警告（PT20H → 3 天）', () => {
    const xml = `<?xml version="1.0"?><Project>
      <Name>圆整</Name>
      <Tasks><Task><UID>1</UID><OutlineLevel>1</OutlineLevel><Name>任务A</Name><Duration>PT20H0M0S</Duration></Task></Tasks>
    </Project>`;
    const result = parseMppXml(xml);
    expect(result.tasks[0]?.duration).toBe(3);
    expect(result.warnings.some((w) => w.code === 'DURATION_ROUNDED')).toBe(true);
  });

  it('不支持约束类型（ALAP）映射为 ASAP 并警告', () => {
    const xml = `<?xml version="1.0"?><Project>
      <Name>约束</Name>
      <Tasks><Task><UID>1</UID><OutlineLevel>1</OutlineLevel><Name>任务A</Name><Duration>PT8H0M0S</Duration><ConstraintType>1</ConstraintType></Task></Tasks>
    </Project>`;
    const result = parseMppXml(xml);
    expect(result.tasks[0]?.constraint.type).toBe('ASAP');
    expect(result.warnings.some((w) => w.code === 'CONSTRAINT_MAPPED')).toBe(true);
  });

  it('空名称任务补「未命名任务」', () => {
    const xml = `<?xml version="1.0"?><Project>
      <Name>空名</Name>
      <Tasks><Task><UID>1</UID><OutlineLevel>1</OutlineLevel><Name></Name><Duration>PT8H0M0S</Duration></Task></Tasks>
    </Project>`;
    const result = parseMppXml(xml);
    expect(result.tasks[0]?.name).toBe('未命名任务');
    expect(result.warnings.some((w) => w.code === 'NAME_EMPTY')).toBe(true);
  });

  it('日历全 0 时降级默认并警告', () => {
    const xml = `<?xml version="1.0"?><Project>
      <Name>日历</Name>
      <Calendars><Calendar><UID>1</UID><Name>空</Name><WeekDays>
        <WeekDay><DayType>2</DayType><DayWorking>0</DayWorking></WeekDay>
      </WeekDays></Calendar></Calendars>
      <Tasks/>
    </Project>`;
    const result = parseMppXml(xml);
    expect(result.calendar?.workdays).toBeUndefined();
    expect(result.warnings.some((w) => w.code === 'CALENDAR_FALLBACK')).toBe(true);
  });
});
