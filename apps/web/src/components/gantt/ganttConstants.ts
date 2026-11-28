/**
 * 甘特图视觉常量（主文档 2.4.1 视觉规范表 / 6.3）。
 * 颜色与尺寸集中在一次定义，组件内不得散落魔法值。
 */

/** 左右两侧行高（必须一致，保证一一对齐） */
export const GANTT_ROW_HEIGHT = 32;
/** 两级表头总高度 */
export const GANTT_HEADER_HEIGHT = 56;
/** 单级表头高度 */
export const GANTT_HEADER_TIER_HEIGHT = 28;
/** 任务条高度 */
export const GANTT_BAR_HEIGHT = 18;
/** 摘要条高度 */
export const GANTT_SUMMARY_HEIGHT = 8;
/** 里程碑菱形边长 */
export const GANTT_MILESTONE_SIZE = 18;
/** 任务条圆角 */
export const GANTT_BAR_RADIUS = 3;

/** 普通任务条 */
export const COLOR_BAR_NORMAL = '#2F6BFF';
/** 关键任务条 */
export const COLOR_BAR_CRITICAL = '#E5484D';
/** 选中任务条描边 */
export const COLOR_BAR_SELECTED = '#1D4ED8';
/** 选中行高亮 */
export const COLOR_ROW_SELECTED = '#EAF0FF';
/** 建依赖拖拽悬停目标行高亮 */
export const COLOR_ROW_LINK_TARGET = '#DBEAFE';
/** 进度深色填充（叠加在任务条颜色之上） */
export const COLOR_PROGRESS_OVERLAY = 'rgba(0, 0, 0, 0.3)';
/** 进度拖拽手柄线（hover 显示于填充右缘，D-76） */
export const COLOR_PROGRESS_HANDLE = '#111827';
/** 摘要条（黑色括号形） */
export const COLOR_SUMMARY = '#111827';
/** 普通里程碑（深灰） */
export const COLOR_MILESTONE_NORMAL = '#374151';
/** 手动重点关注星标（橙，D-68） */
export const COLOR_FLAG_STAR = '#F59E0B';
/** 近关键任务条橙描边（D-84 追加）：非关键且 0 < 总浮时 ≤ 阈值 */
export const COLOR_BAR_NEAR_CRITICAL_STROKE = '#F59E0B';
/** 近关键描边宽度 px */
export const NEAR_CRITICAL_STROKE_WIDTH = 1.5;

/** 非工作日竖条 */
export const COLOR_NON_WORKING = '#F5F5F5';
/** 节假日竖条（略深） */
export const COLOR_HOLIDAY = '#ECECEC';
/** 每日网格竖线 */
export const COLOR_GRID_LINE = '#E5E7EB';
/** 周/月等大单元分隔线（加深） */
export const COLOR_GRID_LINE_MAJOR = '#CBD5E1';
/** 今日线（红虚线） */
export const COLOR_TODAY = '#E5484D';

/** 依赖箭头普通色 */
export const COLOR_LINK_NORMAL = '#9CA3AF';
/** 依赖箭头关键路径色 */
export const COLOR_LINK_CRITICAL = '#E5484D';
/** 依赖箭头线宽 */
export const LINK_STROKE_WIDTH = 1.5;
/** 箭头 marker 尺寸（主文档 6.4：6×6 三角形） */
export const LINK_MARKER_SIZE = 6;
/** 正交折线水平引出长度 */
export const LINK_EXIT_GAP = 16;
/** 同向重叠错开间距 */
export const LINK_OVERLAP_OFFSET = 4;
