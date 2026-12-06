/**
 * 时间记录网页核心领域类型定义（与 docs/DECISIONS.md 保持一致）
 */

/** 一级主分类 */
export interface Category {
  id: string
  name: string
  /** 语义色值（十六进制或 CSS 变量兼容色） */
  color: string
  /** 图标名称（对应 lucide-react 图标标识） */
  icon: string
  order: number
}

/** 时间记录来源 */
export type TimeEntrySource = 'timeline' | 'timer'

/** 时间块记录实体（UTC 毫秒时间戳，允许跨午夜） */
export interface TimeEntry {
  id: string
  title: string
  categoryId: string
  tags: string[]
  note: string
  startTime: number
  endTime: number
  source: TimeEntrySource
  createdAt: number
  updatedAt: number
}

/** 每日复盘小结（按本地自然日 YYYY-MM-DD 存储） */
export interface DailyNote {
  dateKey: string
  content: string
  updatedAt: number
}

/** 辅助计时器预设模板 */
export interface TimerPreset {
  id: string
  title: string
  categoryId: string
  tags: string[]
  order: number
}

/** 持久化中的辅助计时器状态 */
export interface ActiveTimerState {
  id: string
  title: string
  categoryId: string
  tags: string[]
  startedAt: number
}

/** 主题模式 */
export type ThemeMode = 'light' | 'dark' | 'system'

/** 时间轴视图模式 */
export type TimelineViewMode = 'day' | 'week'
