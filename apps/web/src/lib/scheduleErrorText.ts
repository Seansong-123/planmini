/**
 * schedule 校验错误的中文展示（D-85）。
 * 导出拦截明细（ExportMenu）与编辑页顶部错误条（ScheduleErrorBanner）共用；
 * 错误码中文化 + 涉及任务以「WBS 名称」呈现，替代笼统的「导出失败」。
 */
import type { ScheduleError, ScheduledTask } from '@planmini/core';

const CODE_LABELS: Record<ScheduleError['code'], string> = {
  CYCLE: '循环依赖',
  SUMMARY_DEPENDENCY: '摘要任务不能设置依赖',
  INVALID_DEPENDENCY: '依赖数据非法',
  DUPLICATE_ID: '任务 ID 重复',
  INVALID_PROJECT: '项目数据非法',
};

/** 错误码中文名（未知码回退为「排期校验失败」） */
export function scheduleErrorCodeLabel(code: ScheduleError['code']): string {
  return CODE_LABELS[code] ?? '排期校验失败';
}

/** 任务展示名：「1.2 方案设计」 */
export function formatTaskLabel(task: ScheduledTask): string {
  return `${task.wbs} ${task.name}`;
}

/**
 * 单条错误明细行：错误码中文化 + 涉及任务链。
 * CYCLE 按 taskIds 顺序输出环链（首尾闭合）；其余列出涉及任务；
 * 任务不可解析（如引用缺失）时回退展示 core 原始 message。
 */
export function formatScheduleError(
  error: ScheduleError,
  byId: Record<string, ScheduledTask>,
): string {
  const label = scheduleErrorCodeLabel(error.code);
  const named = error.taskIds
    .map((id) => byId[id])
    .filter((task): task is ScheduledTask => task !== undefined)
    .map(formatTaskLabel);
  if (named.length === 0) return `${label}：${error.message}`;
  if (error.code === 'CYCLE') {
    const chain = [...named, named[0]!].join(' → ');
    return `${label}：${chain}`;
  }
  return `${label}：${named.map((name) => `「${name}」`).join('、')}`;
}
