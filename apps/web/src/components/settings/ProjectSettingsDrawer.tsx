/**
 * 项目设置抽屉（主文档 12.3 M2-5）。
 * 项目名称、开始日期、工作日勾选（周一~周日）、节假日增删（单日/按日期范围/法定带入）、
 * 每日工时展示。所有修改走 updateProject → 自动重算 schedule 并触发自动保存。
 * 范围添加与法定带入均为一次 updateProject 写入（一条历史，可撤销），见 D-81。
 * 底部展示应用版本（D-82）：版本号构建时经 define 注入，真值源为 CHANGELOG.md 顶部
 * 版本段，扩展与网页版同一份文案（PlanMini v{版本}），用于核对两边是否同步。
 */
import { useState } from 'react';
import type { ISODate, Project } from '@planmini/core';
import { expandDateRange, mergeHolidayDates } from '../../data/legalHolidaysCN';
import { getAppVersion } from '../../lib/appVersion';
import { Dialog } from '../common/Dialog';
import { LegalHolidayImportDialog } from './LegalHolidayImportDialog';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { NEAR_CRITICAL_MAX_THRESHOLD, NEAR_CRITICAL_MIN_THRESHOLD } from '../wbs/wbsColumns';

const WEEKDAYS: { index: number; label: string }[] = [
  { index: 1, label: '周一' },
  { index: 2, label: '周二' },
  { index: 3, label: '周三' },
  { index: 4, label: '周四' },
  { index: 5, label: '周五' },
  { index: 6, label: '周六' },
  { index: 0, label: '周日' },
];

/** 范围添加超过该天数（闭区间日历日）时弹确认框防误操作 */
const MAX_RANGE_CONFIRM_DAYS = 60;

interface RangeConfirmation {
  dates: ISODate[];
  /** 区间总天数（含首尾） */
  total: number;
  /** 去除与现有节假日重复后的新增天数 */
  newCount: number;
}

interface ProjectSettingsDrawerProps {
  open: boolean;
  onClose(): void;
}

const DATE_INPUT_CLASS =
  'rounded border px-2 py-2 text-sm focus:outline-none focus:border-blue-500';

export function ProjectSettingsDrawer({ open, onClose }: ProjectSettingsDrawerProps) {
  const project = useProjectStore((state) => state.project);
  /** 近关键阈值（D-84 追加）：UI 展示偏好，写 uiStore 即时生效，不走 updateProject */
  const nearCriticalThreshold = useUiStore((state) => state.nearCriticalThreshold);
  const setNearCriticalThreshold = useUiStore((state) => state.setNearCriticalThreshold);
  const [holidayInput, setHolidayInput] = useState<ISODate>('');
  const [rangeStart, setRangeStart] = useState<ISODate>('');
  const [rangeEnd, setRangeEnd] = useState<ISODate>('');
  const [rangeConfirm, setRangeConfirm] = useState<RangeConfirmation | null>(null);
  const [legalOpen, setLegalOpen] = useState(false);

  if (!open || !project) return null;

  const update = (mutator: (draft: Project) => void, label: string): void => {
    useProjectStore.getState().updateProject(mutator, label);
  };

  const toggleWorkday = (index: number): void => {
    const checked = project.calendar.workdays.includes(index);
    if (checked && project.calendar.workdays.length === 1) return; // 至少保留一个工作日
    const next = checked
      ? project.calendar.workdays.filter((d) => d !== index)
      : [...project.calendar.workdays, index].sort((a, b) => a - b);
    update((draft) => {
      draft.calendar.workdays = next;
    }, '修改工作日');
  };

  const addHoliday = (): void => {
    if (!holidayInput) return;
    if (project.calendar.holidays.includes(holidayInput)) return;
    update((draft) => {
      draft.calendar.holidays = mergeHolidayDates(draft.calendar.holidays, [holidayInput]);
    }, '添加节假日');
    setHolidayInput('');
  };

  const removeHoliday = (date: ISODate): void => {
    update((draft) => {
      draft.calendar.holidays = draft.calendar.holidays.filter((d) => d !== date);
    }, '删除节假日');
  };

  /** 结束早于开始时红框拦截（跨年区间允许） */
  const rangeError =
    rangeStart && rangeEnd && rangeEnd < rangeStart ? '结束日期早于开始日期' : null;

  const writeRange = (dates: ISODate[], label: string): void => {
    update((draft) => {
      draft.calendar.holidays = mergeHolidayDates(draft.calendar.holidays, dates);
    }, label);
    setRangeStart('');
    setRangeEnd('');
    setRangeConfirm(null);
  };

  const addRange = (): void => {
    if (!rangeStart || !rangeEnd || rangeError !== null) return;
    const dates = expandDateRange(rangeStart, rangeEnd);
    if (!dates || dates.length === 0) return;
    const newCount = dates.filter((date) => !project.calendar.holidays.includes(date)).length;
    if (newCount === 0) return; // 全部已存在：不写入、不产生历史
    if (dates.length > MAX_RANGE_CONFIRM_DAYS) {
      setRangeConfirm({ dates, total: dates.length, newCount });
      return;
    }
    writeRange(dates, '批量添加节假日');
  };

  const handleLegalImport = (year: number, dates: ISODate[]): void => {
    update((draft) => {
      draft.calendar.holidays = mergeHolidayDates(draft.calendar.holidays, dates);
    }, `带入${year}年法定节假日`);
    setLegalOpen(false);
  };

  return (
    <>
      <div
        className="fixed inset-0 z-40 flex justify-end bg-slate-900/40"
        data-testid="settings-backdrop"
        onClick={onClose}
      >
        <aside
          className="h-full w-[420px] max-w-[92vw] overflow-y-auto bg-white p-6"
          role="dialog"
          aria-label="项目设置"
          data-testid="settings-drawer"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900">项目设置</h2>
            <button
              type="button"
              className="text-sm text-slate-500 hover:text-slate-800"
              onClick={onClose}
              data-testid="settings-close"
            >
              关闭
            </button>
          </div>

          <div className="mt-6 space-y-6">
            <div>
              <label htmlFor="settings-name" className="block text-sm font-medium text-slate-700">
                项目名称
              </label>
              <input
                id="settings-name"
                type="text"
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                value={project.name}
                onChange={(event) =>
                  update((draft) => {
                    draft.name = event.target.value;
                  }, '修改项目名称')
                }
                data-testid="settings-name"
              />
            </div>

            <div>
              <label
                htmlFor="settings-start-date"
                className="block text-sm font-medium text-slate-700"
              >
                开始日期
              </label>
              <input
                id="settings-start-date"
                type="date"
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                value={project.startDate}
                onChange={(event) => {
                  const value = event.target.value;
                  if (!value) return;
                  update((draft) => {
                    draft.startDate = value;
                  }, '修改开始日期');
                }}
                data-testid="settings-start-date"
              />
            </div>

            <fieldset>
              <legend className="text-sm font-medium text-slate-700">工作日</legend>
              <div className="mt-2 grid grid-cols-4 gap-2">
                {WEEKDAYS.map(({ index, label }) => (
                  <label key={index} className="flex items-center gap-1.5 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={project.calendar.workdays.includes(index)}
                      disabled={
                        project.calendar.workdays.includes(index) &&
                        project.calendar.workdays.length === 1
                      }
                      onChange={() => toggleWorkday(index)}
                      data-testid={`workday-${index}`}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>

            <div>
              <span className="block text-sm font-medium text-slate-700">每日工时</span>
              <p className="mt-1 text-sm text-slate-600" data-testid="settings-hours-per-day">
                {project.calendar.hoursPerDay}
              </p>
            </div>

            <div>
              <label
                htmlFor="near-critical-threshold"
                className="block text-sm font-medium text-slate-700"
              >
                近关键阈值（工作日）
              </label>
              <input
                id="near-critical-threshold"
                type="number"
                min={NEAR_CRITICAL_MIN_THRESHOLD}
                max={NEAR_CRITICAL_MAX_THRESHOLD}
                step={1}
                className="mt-1 w-24 rounded border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                value={nearCriticalThreshold}
                onChange={(event) => {
                  const parsed = Number(event.target.value);
                  if (event.target.value === '' || !Number.isFinite(parsed)) return;
                  setNearCriticalThreshold(parsed);
                }}
                data-testid="near-critical-threshold"
              />
              <p className="mt-1 text-xs text-slate-500" data-testid="near-critical-hint">
                总浮时不超过该值的非关键任务按「近关键」橙色提示（WBS 总浮时列数值与甘特条
                橙描边，见图例），延迟传导风险高。改动即时生效，仅保存在本机（展示偏好，
                不写入项目数据）。
              </p>
            </div>

            <div>
              <span className="block text-sm font-medium text-slate-700">节假日</span>
              <div className="mt-2 flex gap-2">
                <input
                  type="date"
                  className="flex-1 rounded border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                  value={holidayInput}
                  onChange={(event) => setHolidayInput(event.target.value)}
                  data-testid="holiday-input"
                />
                <button
                  type="button"
                  className="rounded bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                  onClick={addHoliday}
                  disabled={!holidayInput}
                  data-testid="holiday-add"
                >
                  添加
                </button>
              </div>

              <div className="mt-2 flex gap-2">
                <input
                  type="date"
                  aria-label="节假日范围开始日期"
                  className={`flex-1 ${DATE_INPUT_CLASS} ${
                    rangeError ? 'border-red-500' : 'border-slate-300'
                  }`}
                  value={rangeStart}
                  onChange={(event) => setRangeStart(event.target.value)}
                  data-testid="holiday-range-start"
                />
                <span className="self-center text-xs text-slate-500">至</span>
                <input
                  type="date"
                  aria-label="节假日范围结束日期"
                  className={`flex-1 ${DATE_INPUT_CLASS} ${
                    rangeError ? 'border-red-500' : 'border-slate-300'
                  }`}
                  value={rangeEnd}
                  onChange={(event) => setRangeEnd(event.target.value)}
                  data-testid="holiday-range-end"
                />
                <button
                  type="button"
                  className="rounded bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                  onClick={addRange}
                  disabled={!rangeStart || !rangeEnd || rangeError !== null}
                  data-testid="holiday-range-add"
                >
                  添加
                </button>
              </div>
              {rangeError ? (
                <p className="mt-1 text-xs text-red-600" data-testid="holiday-range-error">
                  {rangeError}
                </p>
              ) : null}
              <button
                type="button"
                className="mt-2 rounded border border-blue-600 px-3 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-50"
                onClick={() => setLegalOpen(true)}
                data-testid="legal-holiday-button"
              >
                带入法定节假日
              </button>
              <ul className="mt-3 space-y-2" data-testid="holiday-list">
                {project.calendar.holidays.length === 0 ? (
                  <li className="text-sm text-slate-500">暂无节假日</li>
                ) : (
                  project.calendar.holidays.map((date) => (
                    <li
                      key={date}
                      className="flex items-center justify-between text-sm text-slate-700"
                    >
                      <span>{date}</span>
                      <button
                        type="button"
                        className="text-xs text-red-600 hover:underline"
                        onClick={() => removeHoliday(date)}
                        data-testid={`holiday-remove-${date}`}
                      >
                        删除
                      </button>
                    </li>
                  ))
                )}
              </ul>
            </div>
          </div>

          <p
            className="mt-8 border-t border-slate-200 pt-4 text-xs text-slate-500"
            data-testid="app-version"
          >
            {`PlanMini v${getAppVersion()}`}
          </p>
        </aside>
      </div>

      <LegalHolidayImportDialog
        open={legalOpen}
        onClose={() => setLegalOpen(false)}
        existingHolidays={project.calendar.holidays}
        onConfirm={handleLegalImport}
      />

      <Dialog
        open={rangeConfirm !== null}
        title="确认批量添加节假日"
        onClose={() => setRangeConfirm(null)}
        footer={
          <>
            <button
              type="button"
              className="rounded border border-slate-300 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50"
              onClick={() => setRangeConfirm(null)}
              data-testid="range-confirm-cancel"
            >
              取消
            </button>
            <button
              type="button"
              className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              onClick={() => rangeConfirm && writeRange(rangeConfirm.dates, '批量添加节假日')}
              data-testid="range-confirm-ok"
            >
              确认添加
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-700" data-testid="range-confirm-text">
          区间 {rangeStart} 至 {rangeEnd} 共 {rangeConfirm?.total ?? 0} 天
          {rangeConfirm && rangeConfirm.newCount < rangeConfirm.total
            ? `（其中 ${rangeConfirm.total - rangeConfirm.newCount} 天已存在，自动跳过）`
            : ''}
          ，将添加 {rangeConfirm?.newCount ?? 0} 天。
        </p>
      </Dialog>
    </>
  );
}
