/**
 * 1,000 任务性能基准（主文档 6.6 / 12.5 M4 / 14.6 第 6 条）。
 * jsdom 无法测真实帧率，本测试门禁「只渲染可视行与相关箭头」：
 * 任务总数 1,000 时，DOM 实际渲染行数远小于总数（可视窗口 ± overscan）。
 * fixture 由 scripts/generate-large-fixture.ts 生成。
 */
import { readFileSync } from 'node:fs';
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Project } from '@planmini/core';
import { projectRepository } from '../../db/projectRepository';
import { resetProjectStoreForTests, useProjectStore } from '../../store/projectStore';
import { resetUiStoreForTests } from '../../store/uiStore';
import { WbsEditor } from '../wbs/WbsEditor';
import { GanttChart } from './GanttChart';
import type { RefObject } from 'react';

const FIXTURE_PATH = '../../../../../fixtures/large-project-1000.json';

function loadFixture(): Project {
  return JSON.parse(readFileSync(new URL(FIXTURE_PATH, import.meta.url), 'utf8')) as Project;
}

let largeProjectId = '';

beforeEach(async () => {
  resetProjectStoreForTests();
  resetUiStoreForTests();
  await projectRepository.database.projects.clear();
  const fixture = loadFixture();
  const created = await projectRepository.create({
    name: fixture.name,
    startDate: fixture.startDate,
    calendar: fixture.calendar,
  });
  await projectRepository.update({
    ...created,
    tasks: fixture.tasks,
    dependencies: fixture.dependencies,
  });
  largeProjectId = created.id;
});

afterEach(async () => {
  resetProjectStoreForTests();
  resetUiStoreForTests();
  await projectRepository.database.projects.clear();
});

describe('GanttChart 1,000 任务虚拟渲染', () => {
  it('schedule 计算全量 1,000 行，DOM 只渲染可视窗口行', { timeout: 60_000 }, async () => {
    await useProjectStore.getState().loadProject(largeProjectId);
    const schedule = useProjectStore.getState().schedule;
    expect(schedule?.ok).toBe(true);
    expect(schedule?.tasks.length).toBe(1000);

    const leftRef: RefObject<HTMLDivElement> = { current: null };
    render(
      <div style={{ display: 'flex', height: 400 }}>
        <WbsEditor scrollRef={leftRef} />
        <GanttChart leftScrollRef={leftRef} today="2026-06-15" />
      </div>,
    );
    await screen.findByTestId('gantt-chart');
    await waitFor(
      () => {
        expect(document.querySelectorAll('[data-testid^="gantt-row-"]').length).toBeGreaterThan(0);
      },
      { timeout: 20_000 },
    );

    const ganttRowCount = document.querySelectorAll('[data-testid^="gantt-row-"]').length;
    const wbsRowCount = document.querySelectorAll('[data-testid^="wbs-row-"]').length;
    const linkCount = document.querySelectorAll('[data-testid^="gantt-link-"]').length;
    const labelCount = document.querySelectorAll('[data-testid^="gantt-bar-label-"]').length;
    const rowsArea = document.querySelector('[data-testid="gantt-rows"]');
    const totalHeight = rowsArea instanceof HTMLElement ? rowsArea.style.height : '';

    // 虚拟化：可视行数（512px/32 + overscan）远小于 1,000
    expect(ganttRowCount).toBeLessThan(60);
    expect(wbsRowCount).toBeLessThan(60);
    // 名称标签跟随可视行渲染（需求变更 3 / D-69：不因标签放大渲染面）
    expect(labelCount).toBeLessThanOrEqual(ganttRowCount);
    // 箭头只画可视行相关（800 条依赖中仅少量落入窗口）
    expect(linkCount).toBeLessThan(ganttRowCount * 4);
    // 但滚动容器高度仍按全量行撑开（虚拟化正确）
    expect(totalHeight).toBe('32000px');
    // 时间轴跨度约 2 年：日缩放轴宽 = (跨度+37 天) × 32px ≈ 24,000+
    const ganttScroll = document.querySelector('[data-testid="gantt-scroll"]');
    expect(ganttScroll).toBeTruthy();
  });

  it('滚动到中段后仍只渲染窗口行（虚拟滚动跟随）', { timeout: 60_000 }, async () => {
    await useProjectStore.getState().loadProject(largeProjectId);
    const leftRef: RefObject<HTMLDivElement> = { current: null };
    render(
      <div style={{ display: 'flex', height: 400 }}>
        <WbsEditor scrollRef={leftRef} />
        <GanttChart leftScrollRef={leftRef} today="2026-06-15" />
      </div>,
    );
    await screen.findByTestId('gantt-chart');
    const ganttScroll = await screen.findByTestId('gantt-scroll');
    const scrollTopStub = { value: 0 };
    Object.defineProperty(ganttScroll, 'scrollTop', {
      configurable: true,
      get: () => scrollTopStub.value,
      set: (next: number) => {
        scrollTopStub.value = next;
      },
    });
    // 直接改 scrollTop 并派发 scroll（虚拟器监听滚动）
    scrollTopStub.value = 16000; // 第 500 行附近
    ganttScroll.dispatchEvent(new Event('scroll'));
    await waitFor(
      () => {
        const firstVisible = document.querySelector('[data-testid^="gantt-row-"]');
        const wbs = firstVisible?.getAttribute('data-task-id') ?? '';
        expect(wbs).not.toBe('');
      },
      { timeout: 20_000 },
    );
    // 窗口行仍是小集合
    expect(document.querySelectorAll('[data-testid^="gantt-row-"]').length).toBeLessThan(60);
    // 窗口已移动到中段（不在最前 60 行的任务集合内）
    const ids = Array.from(document.querySelectorAll('[data-testid^="gantt-row-"]')).map((el) =>
      el.getAttribute('data-task-id'),
    );
    expect(ids).not.toContain('g1-t1');
    expect(
      ids.some((id) => id?.startsWith('g4') || id?.startsWith('g5') || id?.startsWith('g6')),
    ).toBe(true);
  });
});
