/** Excel 手动列映射的字段清单（向导第 2 步用） */
import type { ExcelColumnMapping } from '@planmini/importer';

export interface MappingField {
  key: keyof Omit<ExcelColumnMapping, 'headerRowCount'>;
  label: string;
  required: boolean;
}

export const MAPPING_FIELDS: MappingField[] = [
  { key: 'name', label: '任务名称', required: true },
  { key: 'level', label: '层级', required: false },
  { key: 'taskType', label: '任务类型（里程碑）', required: false },
  { key: 'duration', label: '工期(工作日)', required: false },
  { key: 'start', label: '开始日期', required: false },
  { key: 'finish', label: '完成日期', required: false },
  { key: 'predecessors', label: '前置任务', required: false },
  { key: 'owner', label: '负责人', required: false },
  { key: 'progress', label: '进度(%)', required: false },
  { key: 'notes', label: '备注', required: false },
];
