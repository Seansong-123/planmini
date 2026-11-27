/**
 * 顶部警告条测试（主文档 12.6 M5-4 / 5.1）。
 * schedule.warnings 汇总展示；无警告不渲染；MSO 冲突可见。
 */
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { projectRepository } from '../../db/projectRepository';
import { resetProjectStoreForTests } from '../../store/projectStore';
import { resetUiStoreForTests } from '../../store/uiStore';
import { seedAndLoad, type SeedProjectSpec } from '../../test-helpers/projects';
import { WarningBanner } from './WarningBanner';

/** MSO 与依赖冲突：t2 依赖 t1，MSO 设早于依赖推导日期 */
const CONFLICT: SeedProjectSpec = {
  startDate: '2026-01-05',
  tasks: [
    { id: 'a1', name: '需求分析', duration: 5 },
    { id: 'a2', name: '方案设计', duration: 1, constraint: { type: 'MSO', date: '2026-01-05' } },
  ],
  deps: [{ predecessorId: 'a1', successorId: 'a2' }],
};

beforeEach(() => {
  resetProjectStoreForTests();
  resetUiStoreForTests();
});

afterEach(async () => {
  resetProjectStoreForTests();
  resetUiStoreForTests();
  await projectRepository.database.projects.clear();
});

describe('WarningBanner（M5-4）', () => {
  it('MSO 冲突时展示黄色警告条与条数', async () => {
    await seedAndLoad(CONFLICT);
    render(<WarningBanner />);
    expect(screen.getByTestId('warning-banner')).toBeTruthy();
    expect(screen.getByTestId('warning-banner-count').textContent).toContain('1');
    expect(screen.getAllByTestId('warning-banner-item')[0]?.textContent).toContain('约束');
  });

  it('无警告时不渲染', async () => {
    await seedAndLoad({
      startDate: '2026-01-05',
      tasks: [{ id: 'a1', name: '需求分析', duration: 5 }],
    });
    render(<WarningBanner />);
    expect(screen.queryByTestId('warning-banner')).toBeNull();
  });
});
