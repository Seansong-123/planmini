/**
 * 内置经典项目模板（D-75）。
 *
 * - 模板 JSON 静态 import 随构建打包，模块加载期经 templateSchema 守卫校验，
 *   非法模板在开发期即抛错；
 * - buildProjectFromTemplate 复用 projectFile 的 reassignProjectIds 重分配
 *   全部 id 并重建依赖引用（与 JSON 导入同链路），进度归 0、约束统一 ASAP、
 *   丢弃 flagged；项目级 id/时间戳由 projectStore 落库时刷新。
 */
import type { ISODate, Project, WorkCalendar } from '@planmini/core';
import { reassignProjectIds } from '../lib/projectFile';
import softwareJson from './软件研发项目.json';
import productLaunchJson from './产品发布.json';
import marketingJson from './营销活动策划.json';
import websiteJson from './网站改版.json';
import { parseTemplateData, type ProjectTemplateData } from './templateSchema';

export type { ProjectTemplateData } from './templateSchema';

export interface ProjectTemplate {
  /** 稳定标识（用于单选与 data-testid） */
  id: string;
  name: string;
  /** 一句话简介 */
  description: string;
  /** 声明的任务行数（含摘要与里程碑），与 data.tasks.length 一致 */
  taskCount: number;
  data: ProjectTemplateData;
}

export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  {
    id: 'software-dev',
    name: '软件研发项目',
    description: '从立项、需求、设计、开发到测试发布的标准研发流程',
    taskCount: 16,
    data: parseTemplateData(softwareJson),
  },
  {
    id: 'product-launch',
    name: '产品发布',
    description: '定价包装、渠道内测到发布会与复盘的上市流程',
    taskCount: 13,
    data: parseTemplateData(productLaunchJson),
  },
  {
    id: 'marketing-campaign',
    name: '营销活动策划',
    description: '预算、创意、物料、投放到复盘的活动全流程',
    taskCount: 15,
    data: parseTemplateData(marketingJson),
  },
  {
    id: 'website-revamp',
    name: '网站改版',
    description: '官网改版标准阶段：启动、需求设计、开发、测试上线与移交',
    taskCount: 20,
    data: parseTemplateData(websiteJson),
  },
];

export function getProjectTemplate(id: string): ProjectTemplate {
  const found = PROJECT_TEMPLATES.find((template) => template.id === id);
  if (!found) {
    throw new Error(`未知项目模板：${id}`);
  }
  return found;
}

/**
 * 由模板数据构建新项目：深拷贝模板任务/依赖（逐字段重建，天然丢弃
 * flagged/collapsed）→ 进度归 0、约束统一 ASAP → reassignProjectIds
 * 重分配全部 id 并重建依赖引用。项目 id/createdAt/updatedAt 由仓储落库时刷新。
 */
export function buildProjectFromTemplate(
  data: ProjectTemplateData,
  input: { name: string; startDate: ISODate; calendar: WorkCalendar },
): Project {
  const tasks = data.tasks.map((task) => ({
    id: task.id,
    parentId: task.parentId,
    order: task.order,
    name: task.name,
    type: task.type,
    duration: task.duration,
    constraint: { type: 'ASAP' } as const,
    progress: 0,
    owner: task.owner,
    notes: task.notes,
  }));
  const dependencies = data.dependencies.map((dep) => ({
    id: dep.id,
    predecessorId: dep.predecessorId,
    successorId: dep.successorId,
    type: dep.type,
    lag: dep.lag,
  }));
  const draft: Project = {
    schemaVersion: 1,
    id: 'template',
    name: input.name,
    startDate: input.startDate,
    calendar: input.calendar,
    tasks,
    dependencies,
    createdAt: '',
    updatedAt: '',
  };
  return reassignProjectIds(draft);
}
