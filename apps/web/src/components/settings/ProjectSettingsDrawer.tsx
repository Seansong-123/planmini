/**
 * 项目设置抽屉（主文档 12.3 M2-5）。
 * 项目名称、开始日期、工作日勾选（周一~周日）、节假日增删、每日工时展示。
 * 所有修改走 updateProject → 自动重算 schedule 并触发自动保存。
 */
import { useState } from 'react';
import type { ISODate, Project } from '@planmini/core';
import { useProjectStore } from '../../store/projectStore';

const WEEKDAYS: { index: number; label: string }[] = [
  { index: 1, label: '周一' },
  { index: 2, label: '周二' },
  { index: 3, label: '周三' },
  { index: 4, label: '周四' },
  { index: 5, label: '周五' },
  { index: 6, label: '周六' },
  { index: 0, label: '周日' },
];

interface ProjectSettingsDrawerProps {
  open: boolean;
  onClose(): void;
}

export function ProjectSettingsDrawer({ open, onClose }: ProjectSettingsDrawerProps) {
  const project = useProjectStore((state) => state.project);
  const [holidayInput, setHolidayInput] = useState<ISODate>('');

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
    const next = [...project.calendar.holidays, holidayInput].sort();
    update((draft) => {
      draft.calendar.holidays = next;
    }, '添加节假日');
    setHolidayInput('');
  };

  const removeHoliday = (date: ISODate): void => {
    update((draft) => {
      draft.calendar.holidays = draft.calendar.holidays.filter((d) => d !== date);
    }, '删除节假日');
  };

  return (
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
      </aside>
    </div>
  );
}
