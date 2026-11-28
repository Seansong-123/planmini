/**
 * 新建项目对话框（主文档 12.3 M2-3）。
 * 表单顶部「从模板开始」（D-75）：空白项目（默认）或内置经典模板；
 * 选中模板后名称自动预填「{模板名}副本」且可修改。
 * 名称 + 开始日期（默认今天，非工作日顺延）+ 日历模板 5x8/6x8/7x8。
 * 切换日历模板时开始日期按新日历重新顺延。
 */
import { useEffect, useState } from 'react';
import type { ISODate } from '@planmini/core';
import { useProjectStore } from '../../store/projectStore';
import { PROJECT_TEMPLATES } from '../../templates';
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

/** 空白项目在模板单选组中的伪 id */
const BLANK_SOURCE_ID = 'blank';

export function CreateProjectDialog({ open, onClose, onCreated }: CreateProjectDialogProps) {
  const [sourceId, setSourceId] = useState<string>(BLANK_SOURCE_ID);
  const [name, setName] = useState('');
  const [templateId, setTemplateId] = useState<CalendarTemplateId>('5x8');
  const [startDate, setStartDate] = useState<ISODate>('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSourceId(BLANK_SOURCE_ID);
    setName('');
    setTemplateId('5x8');
    setStartDate(defaultStartDate(getTemplate('5x8').calendar));
    setSubmitting(false);
  }, [open]);

  const handleCalendarTemplateChange = (id: CalendarTemplateId): void => {
    setTemplateId(id);
    setStartDate(defaultStartDate(getTemplate(id).calendar));
  };

  /** 选中内置模板：名称预填「{模板名}副本」（仍可修改） */
  const handleSourceSelect = (id: string): void => {
    setSourceId(id);
    if (id !== BLANK_SOURCE_ID) {
      const template = PROJECT_TEMPLATES.find((tpl) => tpl.id === id);
      if (template) setName(`${template.name}副本`);
    }
  };

  const canSubmit = name.trim().length > 0 && startDate !== '' && !submitting;

  const handleSubmit = async (): Promise<void> => {
    const trimmed = name.trim();
    if (!trimmed || !startDate || submitting) return;
    setSubmitting(true);
    const selected = PROJECT_TEMPLATES.find((tpl) => tpl.id === sourceId);
    const id = await useProjectStore.getState().createProject({
      name: trimmed,
      startDate,
      calendarTemplate: templateId,
      ...(selected ? { template: selected.data } : {}),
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
      <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
        <fieldset>
          <legend className="block text-sm font-medium text-slate-700">从模板开始</legend>
          <div className="mt-2 space-y-2">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="radio"
                name="project-source"
                value={BLANK_SOURCE_ID}
                checked={sourceId === BLANK_SOURCE_ID}
                onChange={() => handleSourceSelect(BLANK_SOURCE_ID)}
                data-testid="create-template-blank"
              />
              空白项目（不预置任务）
            </label>
            {PROJECT_TEMPLATES.map((template) => (
              <label
                key={template.id}
                className="flex cursor-pointer items-start gap-2 rounded border border-slate-200 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
              >
                <input
                  type="radio"
                  name="project-source"
                  value={template.id}
                  checked={sourceId === template.id}
                  onChange={() => handleSourceSelect(template.id)}
                  className="mt-1"
                  data-testid={`create-template-${template.id}`}
                />
                <span>
                  <span className="block font-medium text-slate-900">{template.name}</span>
                  <span className="mt-0.5 block text-xs text-slate-500">
                    {template.description}
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-500">
                    {template.taskCount} 个任务
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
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
                  onChange={() => handleCalendarTemplateChange(template.id)}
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
