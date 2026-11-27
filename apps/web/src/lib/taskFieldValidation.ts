/**
 * 行内编辑字段校验（主文档 2.3.3）。
 * 任务名称不能为空（空则自动填「新任务」）；工期整数 0–3650（里程碑必须 0）；
 * 进度整数 0–100；负责人/备注为自由文本。
 */

export type FieldValidation<T> = { ok: true; value: T } | { ok: false; error: string };

export const MAX_DURATION = 3650;
export const EMPTY_NAME_FALLBACK = '新任务';

export function validateName(raw: string): { ok: true; value: string } {
  const value = raw.trim();
  return { ok: true, value: value === '' ? EMPTY_NAME_FALLBACK : value };
}

export function validateDuration(raw: string, isMilestone: boolean): FieldValidation<number> {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) {
    return { ok: false, error: '工期必须为 0–3650 的整数' };
  }
  const value = Number(text);
  if (value > MAX_DURATION) {
    return { ok: false, error: `工期不能超过 ${MAX_DURATION} 个工作日` };
  }
  if (isMilestone && value !== 0) {
    return { ok: false, error: '里程碑工期必须为 0' };
  }
  return { ok: true, value };
}

export function validateProgress(raw: string): FieldValidation<number> {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) {
    return { ok: false, error: '进度必须为 0–100 的整数' };
  }
  const value = Number(text);
  if (value > 100) {
    return { ok: false, error: '进度不能超过 100' };
  }
  return { ok: true, value };
}

export function validateText(raw: string): { ok: true; value: string } {
  return { ok: true, value: raw };
}
