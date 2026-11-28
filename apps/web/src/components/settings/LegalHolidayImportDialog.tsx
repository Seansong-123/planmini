/**
 * 法定节假日带入确认弹窗（D-81）。
 * 年份下拉仅列已查证年份；确认前列出该年各假期名称与日期范围、将添加数量
 * （排除与现有节假日重复的日期）；并明确「调休上班日暂不支持标记为工作日」的模型边界。
 * 写入由父组件经 updateProject 一次完成（一条历史，可撤销）。
 */
import { useState } from 'react';
import type { ISODate } from '@planmini/core';
import {
  expandDateRange,
  getLegalHolidayYear,
  getLegalHolidayYears,
} from '../../data/legalHolidaysCN';
import { Dialog } from '../common/Dialog';

interface LegalHolidayImportDialogProps {
  open: boolean;
  onClose(): void;
  /** 当前项目节假日，用于在确认前计算重复跳过数量 */
  existingHolidays: readonly ISODate[];
  /** 确认带入：dates 为排除重复后的新增日期，year 为所选年份 */
  onConfirm(year: number, dates: ISODate[]): void;
}

export function LegalHolidayImportDialog({
  open,
  onClose,
  existingHolidays,
  onConfirm,
}: LegalHolidayImportDialogProps) {
  const [legalYear, setLegalYear] = useState<number>(getLegalHolidayYears()[0] ?? 0);
  const yearData = getLegalHolidayYear(legalYear);
  const allDates = yearData
    ? yearData.holidays.flatMap((holiday) => {
        const dates = expandDateRange(holiday.startDate, holiday.endDate);
        return dates ?? [];
      })
    : [];
  const newDates = allDates.filter((date) => !existingHolidays.includes(date));
  const skipped = allDates.length - newDates.length;

  return (
    <Dialog
      open={open}
      title="带入法定节假日"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="rounded border border-slate-300 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50"
            onClick={onClose}
          >
            取消
          </button>
          <button
            type="button"
            className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            onClick={() => yearData && onConfirm(yearData.year, newDates)}
            disabled={newDates.length === 0}
            data-testid="legal-holiday-confirm"
          >
            确认带入
          </button>
        </>
      }
    >
      {!yearData ? (
        <p className="text-sm text-slate-600">暂无已查证的法定节假日数据。</p>
      ) : (
        <div className="space-y-3">
          <div>
            <label
              htmlFor="legal-holiday-year"
              className="block text-sm font-medium text-slate-700"
            >
              年份
            </label>
            <select
              id="legal-holiday-year"
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              value={legalYear}
              onChange={(event) => setLegalYear(Number(event.target.value))}
              data-testid="legal-holiday-year"
            >
              {getLegalHolidayYears().map((year) => (
                <option key={year} value={year}>
                  {year} 年
                </option>
              ))}
            </select>
          </div>
          <ul className="space-y-1 text-sm text-slate-700" data-testid="legal-holiday-list">
            {yearData.holidays.map((holiday) => (
              <li key={holiday.name} className="flex items-center justify-between">
                <span>{holiday.name}</span>
                <span className="text-slate-500">
                  {holiday.startDate === holiday.endDate
                    ? holiday.startDate
                    : `${holiday.startDate} ~ ${holiday.endDate}`}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-sm font-medium text-slate-800" data-testid="legal-holiday-count">
            将添加 {newDates.length} 个节假日
            {skipped > 0 ? `（${skipped} 个与现有节假日重复，自动跳过）` : ''}。
          </p>
          {yearData.adjustedWorkdays.length > 0 ? (
            <p
              className="text-xs leading-5 text-amber-700"
              data-testid="legal-holiday-adjusted-note"
            >
              {`注：${yearData.year} 年调休上班日（${yearData.adjustedWorkdays
                .map((day) => day.date)
                .join('、')}）暂不支持标记为工作日，涉及调休的项目请用范围添加或手动补齐工期。`}
            </p>
          ) : null}
        </div>
      )}
    </Dialog>
  );
}
