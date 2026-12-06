import type { Category, TimerPreset } from '../types/time'

/** 预设一级分类（柔和现代工具风语义色板） */
export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'work', name: '工作', color: '#3b82f6', icon: 'Briefcase', order: 0 },
  { id: 'study', name: '学习', color: '#8b5cf6', icon: 'BookOpen', order: 1 },
  { id: 'life', name: '生活', color: '#10b981', icon: 'Coffee', order: 2 },
  { id: 'sport', name: '运动', color: '#f59e0b', icon: 'Dumbbell', order: 3 },
  { id: 'entertainment', name: '娱乐', color: '#ec4899', icon: 'Gamepad2', order: 4 },
  { id: 'sleep', name: '睡眠', color: '#6366f1', icon: 'Moon', order: 5 },
]

/** 预设辅助计时模板 */
export const DEFAULT_TIMER_PRESETS: TimerPreset[] = [
  { id: 'preset-deep-work', title: '深度工作', categoryId: 'work', tags: ['专注'], order: 0 },
  { id: 'preset-reading', title: '阅读学习', categoryId: 'study', tags: ['成长'], order: 1 },
  { id: 'preset-workout', title: '运动锻炼', categoryId: 'sport', tags: ['健康'], order: 2 },
]

/** 供自定义分类选择的高可读色板 */
export const CATEGORY_COLOR_PALETTE = [
  '#3b82f6', // 蓝
  '#8b5cf6', // 紫
  '#10b981', // 绿
  '#f59e0b', // 琥珀
  '#ec4899', // 粉
  '#6366f1', // 靛
  '#06b6d4', // 青
  '#ef4444', // 红
  '#84cc16', // 青柠
  '#64748b', // 石板灰
]

/** 可选分类图标列表 */
export const CATEGORY_ICON_OPTIONS = [
  'Briefcase',
  'BookOpen',
  'Coffee',
  'Dumbbell',
  'Gamepad2',
  'Moon',
  'Code2',
  'Music',
  'Heart',
  'Sparkles',
]
