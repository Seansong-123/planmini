/**
 * 新建项目对话框（主文档 12.3 M2-3）。
 * 名称 + 开始日期（默认今天，非工作日顺延）+ 日历模板 5x8/6x8/7x8。
 * 切换模板时开始日期按新模板重新顺延。
 */
import { useEffect, useState } from 'react';
import type { ISODate } from '@planmini/core';
import { useProjectStore } from '../../store/projectStore';
import {
  CALENDAR_TEMPLATES,
  defaultStartDate,
  getTemplate,
  type CalendarTemplateId,
} from '../../lib/calendarTemplates';
import { Dialog } from '../common/Dialog';

interface CreateProjectDialogProps {
  open: boolean;
  onClose(): void;
  onCreated(id: string): void;
}

export function CreateProjectDialog({ open, onClose, onCreated }: CreateProjectDialogProps) {
  const [name, setName] = useState('');
  const [templateId, setTemplateId] = useState<CalendarTemplateId>('5x8');
  const [startDate, setStartDate] = useState<ISODate>('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName('');
    setTemplateId('5x8');
    setStartDate(defaultStartDate(getTemplate('5x8').calendar));
    setSubmitting(false);
  }, [open]);

  const handleTemplateChange = (id: CalendarTemplateId): void => {
    setTemplateId(id);
    setStartDate(defaultStartDate(getTemplate(id).calendar));
  };

  const canSubmit = name.trim().length > 0 && startDate !== '' && !submitting;

  const handleSubmit = async (): Promise<void> => {
    const trimmed = name.trim();
    if (!trimmed || !startDate || submitting) return;
    setSubmitting(true);
    const id = await useProjectStore.getState().createProject({
      name: trimmed,
      startDate,
      calendarTemplate: templateId,
    });
    onCreated(id);
  };

  return (
    <Dialog
      open={open}
      title="新建项目"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="rounded border border-slate-300 px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
            onClick={onClose}
            data-testid="create-cancel"
          >
            取消
          </button>
          <button
            type="button"
            className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            onClick={() => void handleSubmit()}
            disabled={!canSubmit}
            data-testid="create-submit"
          >
            创建
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label htmlFor="create-name" className="block text-sm font-medium text-slate-700">
            项目名称
          </label>
          <input
            id="create-name"
            type="text"
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            placeholder="例如：新车型上市计划"
            value={name}
            onChange={(event) => setName(event.target.value)}
            data-testid="create-name"
          />
        </div>
        <div>
          <label htmlFor="create-start-date" className="block text-sm font-medium text-slate-700">
            开始日期
          </label>
          <input
            id="create-start-date"
            type="date"
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
            data-testid="create-start-date"
          />
          <p className="mt-1 text-xs text-slate-500">默认今天；非工作日自动顺延到下一个工作日。</p>
        </div>
        <fieldset>
          <legend className="block text-sm font-medium text-slate-700">日历模板</legend>
          <div className="mt-2 space-y-2">
            {CALENDAR_TEMPLATES.map((template) => (
              <label key={template.id} className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="radio"
                  name="calendar-template"
                  value={template.id}
                  checked={templateId === template.id}
                  onChange={() => handleTemplateChange(template.id)}
                  data-testid={`template-${template.id}`}
                />
                {template.label}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
    </Dialog>
  );
}
