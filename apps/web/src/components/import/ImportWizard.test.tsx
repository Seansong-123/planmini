import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type ExcelJSModule from 'exceljs';
import { projectRepository } from '../../db/projectRepository';
import { resetProjectStoreForTests } from '../../store/projectStore';
import { ImportWizard } from './ImportWizard';

// vitest 以 apps/web 为 cwd 运行，仓库根在上两级
const FIXTURE_XML = readFileSync(
  join(process.cwd(), '../../packages/importer/fixtures/sample-project.xml'),
  'utf-8',
);

/**
 * ExcelJS writeBuffer 返回 Node Buffer（可能带内存池偏移），
 * jsdom 的 File 构造不能正确处理视图，统一拷贝为独立 ArrayBuffer。
 */

async function buildTemplateExcel(): Promise<Uint8Array> {
  const ExcelJS: typeof ExcelJSModule = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('任务清单');
  sheet.addRow([
    'WBS编码',
    '层级',
    '任务名称',
    '任务类型',
    '工期(工作日)',
    '开始日期',
    '完成日期',
    '前置任务',
    '负责人',
    '进度(%)',
    '关键路径',
    '备注',
  ]);
  sheet.addRow([
    '1',
    1,
    'Excel 导入源',
    '任务',
    2,
    new Date(2026, 0, 5, 12),
    new Date(2026, 0, 6, 12),
    '',
    '张三',
    10,
    '否',
    '',
  ]);
  sheet.addRow([
    '2',
    1,
    '后续任务',
    '任务',
    1,
    new Date(2026, 0, 7, 12),
    new Date(2026, 0, 7, 12),
    '1FS',
    '',
    0,
    '否',
    '',
  ]);
  // ExcelJS 在 Node 下返回 Buffer（跨 realm，不能依赖 instanceof）；
  // 用 from() 拷贝为本环境 Uint8Array 视图，File 构造按 ArrayBufferView 处理。
  const copy = Uint8Array.from((await workbook.xlsx.writeBuffer()) as unknown as ArrayLike<number>);
  return copy;
}

beforeEach(async () => {
  await projectRepository.database.projects.clear();
  resetProjectStoreForTests();
});

afterEach(async () => {
  resetProjectStoreForTests();
  await projectRepository.database.projects.clear();
});

/** 记录最近一次路由地址，用于断言导入后的跳转 */
let lastPath = '';
function LocationProbe(): null {
  const location = useLocation();
  lastPath = location.pathname;
  return null;
}

function renderWizard(): void {
  lastPath = '/project/seed';
  render(
    <MemoryRouter initialEntries={['/project/seed']}>
      <LocationProbe />
      <Routes>
        <Route path="/project/:id" element={<ImportWizard open onClose={() => undefined} />} />
        <Route path="*" element={<p>编辑器占位</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

function makeFile(content: BlobPart, name: string, type: string): File {
  return new File([content], name, { type });
}

async function chooseFile(file: File): Promise<void> {
  console.error('DBG file.size =', file.size);
  const input = (await screen.findByTestId('import-file-input')) as HTMLInputElement;
  fireEvent.change(input, { target: { files: [file] } });
}

describe('ImportWizard 第 1 步：选择文件', () => {
  it('选择 .mpp 进入本地转换流程：sidecar 未运行时显示引导面板（D-80）', async () => {
    renderWizard();
    await chooseFile(makeFile('binary-ish', 'plan.mpp', 'application/octet-stream'));
    // jsdom 下 fetch 127.0.0.1:8377 必然失败 → probeConverter 返回 null → 引导面板
    const setup = await screen.findByTestId('mpp-setup');
    expect(setup.textContent).toContain('数据不出本机');
    expect(setup.textContent).toContain('fetch-mpp-converter.py');
    // 未进入预览步骤
    expect(screen.queryByTestId('import-counts')).toBeNull();
  });

  it('选择 .json 提示走「导入 JSON」入口', async () => {
    renderWizard();
    await chooseFile(makeFile('{}', 'backup.planmini.json', 'application/json'));
    const error = await screen.findByTestId('import-file-error');
    expect(error.textContent).toContain('导入 JSON');
  });

  it('未知类型提示不支持的文件', async () => {
    renderWizard();
    await chooseFile(makeFile('x', 'file.txt', 'text/plain'));
    const error = await screen.findByTestId('import-file-error');
    expect(error.textContent).toContain('不支持的文件类型');
  });
});

describe('ImportWizard 第 2/3 步：XML 全流程', () => {
  it('解析 → 预览数量 → 创建新项目并跳转', async () => {
    renderWizard();
    await chooseFile(makeFile(FIXTURE_XML, 'sample-project.xml', 'text/xml'));
    const counts = await screen.findByTestId('import-counts');
    expect(counts.textContent).toContain('任务 10');
    expect(counts.textContent).toContain('依赖 5');
    expect(counts.textContent).toContain('里程碑 1');
    // 开始日期取自 XML
    expect((screen.getByTestId('import-start-date') as HTMLInputElement).value).toBe('2026-01-05');
    fireEvent.click(screen.getByTestId('import-next'));
    expect((screen.getByTestId('import-project-name') as HTMLInputElement).value).toBe(
      '样例 XML 项目（导入）',
    );
    fireEvent.click(screen.getByTestId('import-create'));
    await waitFor(
      async () => {
        const list = await projectRepository.list();
        expect(list).toHaveLength(1);
        expect(list[0]?.name).toBe('样例 XML 项目（导入）');
        expect(list[0]?.tasks).toHaveLength(10);
        expect(list[0]?.dependencies).toHaveLength(5);
      },
      { timeout: 3000 },
    );
    // 导入完成后跳转到新项目编辑页（不同 id）
    await waitFor(() => {
      expect(lastPath).not.toBe('/project/seed');
      expect(lastPath.startsWith('/project/')).toBe(true);
    });
  }, 15000);

  it('损坏 XML 显示错误不进入预览', async () => {
    renderWizard();
    await chooseFile(makeFile('<Project><Name>x', 'broken.xml', 'text/xml'));
    const error = await screen.findByTestId('import-file-error');
    expect(error.textContent).toContain('损坏');
    expect(screen.queryByTestId('import-counts')).toBeNull();
  });
});

describe('ImportWizard 第 2/3 步：Excel 全流程', () => {
  it('模板 Excel → 预览 → 创建', async () => {
    const buffer = await buildTemplateExcel();
    renderWizard();
    await chooseFile(
      makeFile(
        buffer,
        'template.xlsx',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      ),
    );
    try {
      const counts = await screen.findByTestId('import-counts', {}, { timeout: 15000 });
      expect(counts.textContent).toContain('任务 2');
      expect(counts.textContent).toContain('依赖 1');
    } catch (e) {
      console.error(
        'DBG failed; error banner =',
        screen.queryByTestId('import-file-error')?.textContent ?? 'none',
      );
      throw e;
    }
    fireEvent.click(screen.getByTestId('import-next'));
    expect((screen.getByTestId('import-project-name') as HTMLInputElement).value).toBe(
      'Excel 导入项目（导入）',
    );
    fireEvent.click(screen.getByTestId('import-create'));
    await waitFor(
      async () => {
        const list = await projectRepository.list();
        expect(list).toHaveLength(1);
        expect(list[0]?.name).toBe('Excel 导入项目（导入）');
        expect(list[0]?.tasks).toHaveLength(2);
        const names = list[0]?.tasks.map((task) => task.name);
        expect(names).toContain('Excel 导入源');
        expect(names).toContain('后续任务');
      },
      { timeout: 3000 },
    );
  }, 20000);

  it('切换到「保留导入日期」模式可选', async () => {
    const buffer = await buildTemplateExcel();
    renderWizard();
    await chooseFile(makeFile(buffer, 'template.xlsx', 'application/octet-stream'));
    await screen.findByTestId('import-counts', {}, { timeout: 15000 });
    fireEvent.click(screen.getByTestId('import-mode-keep'));
    expect((screen.getByTestId('import-mode-keep') as HTMLInputElement).checked).toBe(true);
  }, 20000);
});
