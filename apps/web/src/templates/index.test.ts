import { schedule } from '@planmini/core';
import { describe, expect, it } from 'vitest';
import { buildProjectFromTemplate, getProjectTemplate, PROJECT_TEMPLATES } from './index';

const CALENDAR_5X8 = { workdays: [1, 2, 3, 4, 5], holidays: [], hoursPerDay: 8 };

describe('内置项目模板（D-75）', () => {
  it('注册 4 套模板且声明任务数与数据一致', () => {
    expect(PROJECT_TEMPLATES).toHaveLength(4);
    for (const template of PROJECT_TEMPLATES) {
      expect(template.data.tasks.length).toBe(template.taskCount);
      expect(template.name.length).toBeGreaterThan(0);
      expect(template.description.length).toBeGreaterThan(0);
    }
  });

  it('软件研发/产品发布/营销活动模板 12~18 行，网站改版 20 行', () => {
    for (const id of ['software-dev', 'product-launch', 'marketing-campaign']) {
      const count = getProjectTemplate(id).data.tasks.length;
      expect(count).toBeGreaterThanOrEqual(12);
      expect(count).toBeLessThanOrEqual(18);
    }
    expect(getProjectTemplate('website-revamp').data.tasks).toHaveLength(20);
  });

  it('每套模板含至少 1 个里程碑、两级以上 WBS、FS/SS 混合依赖', () => {
    for (const template of PROJECT_TEMPLATES) {
      const { tasks, dependencies } = template.data;
      expect(tasks.some((task) => task.type === 'milestone')).toBe(true);
      expect(tasks.some((task) => task.parentId === null)).toBe(true);
      expect(tasks.some((task) => task.parentId !== null)).toBe(true);
      expect(dependencies.some((dep) => dep.type === 'FS')).toBe(true);
      expect(dependencies.some((dep) => dep.type === 'SS')).toBe(true);
    }
  });

  it('依赖引用在模板内自洽（全部指向存在的任务）', () => {
    for (const template of PROJECT_TEMPLATES) {
      const taskIds = new Set(template.data.tasks.map((task) => task.id));
      for (const dep of template.data.dependencies) {
        expect(taskIds.has(dep.predecessorId)).toBe(true);
        expect(taskIds.has(dep.successorId)).toBe(true);
      }
    }
  });

  it('模板任务进度全 0、约束全 ASAP、无 flagged', () => {
    for (const template of PROJECT_TEMPLATES) {
      for (const task of template.data.tasks) {
        expect(task.progress).toBe(0);
        expect(task.constraint).toEqual({ type: 'ASAP' });
        expect(task.flagged).toBeUndefined();
      }
    }
  });

  it('负责人为中文角色名（无真实姓名）', () => {
    for (const template of PROJECT_TEMPLATES) {
      for (const task of template.data.tasks) {
        if (task.owner !== '') {
          expect(task.owner).toMatch(/^(项目经理|产品|设计|研发|测试|运营)$/);
        }
      }
    }
  });
});

describe('buildProjectFromTemplate', () => {
  it('重分配全部 id 并重建依赖引用', () => {
    const template = getProjectTemplate('software-dev');
    const placeholderIds = new Set(template.data.tasks.map((task) => task.id));
    const project = buildProjectFromTemplate(template.data, {
      name: '软件研发项目副本',
      startDate: '2026-01-05',
      calendar: CALENDAR_5X8,
    });
    expect(project.tasks.length).toBe(template.data.tasks.length);
    for (const task of project.tasks) {
      expect(placeholderIds.has(task.id)).toBe(false);
      if (task.parentId !== null) {
        // 父引用也指向新 id
        expect(project.tasks.some((parent) => parent.id === task.parentId)).toBe(true);
      }
    }
    const newIds = new Set(project.tasks.map((task) => task.id));
    expect(project.dependencies.length).toBe(template.data.dependencies.length);
    for (const dep of project.dependencies) {
      expect(newIds.has(dep.predecessorId)).toBe(true);
      expect(newIds.has(dep.successorId)).toBe(true);
    }
  });

  it('进度归 0、约束统一 ASAP、使用传入的开始日期与名称', () => {
    const template = getProjectTemplate('product-launch');
    const project = buildProjectFromTemplate(template.data, {
      name: '产品发布副本',
      startDate: '2026-03-02',
      calendar: CALENDAR_5X8,
    });
    for (const task of project.tasks) {
      expect(task.progress).toBe(0);
      expect(task.constraint).toEqual({ type: 'ASAP' });
      expect(task.flagged).toBeUndefined();
    }
    expect(project.name).toBe('产品发布副本');
    expect(project.startDate).toBe('2026-03-02');
  });

  it('模板项目可被 CPM 排期：无环、无摘要依赖、首任务按开始日期起算', () => {
    for (const template of PROJECT_TEMPLATES) {
      const project = buildProjectFromTemplate(template.data, {
        name: `${template.name}副本`,
        startDate: '2026-01-05',
        calendar: CALENDAR_5X8,
      });
      const result = schedule(project);
      expect(result.ok).toBe(true);
      const firstTask = result.tasks.find((task) => task.parentId === null);
      expect(firstTask?.start).toBe('2026-01-05');
    }
  });
});
