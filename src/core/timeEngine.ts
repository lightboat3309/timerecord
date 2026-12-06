import type { TimeEntry } from '../types/time'

export const MINUTE_MS = 60 * 1000
export const HOUR_MS = 60 * MINUTE_MS
export const SNAP_MINUTES = 15
export const SNAP_MS = SNAP_MINUTES * MINUTE_MS
export const MIN_ENTRY_DURATION_MS = MINUTE_MS

/** 当日时间轴投影片段（支持跨午夜自动切片） */
export interface DaySegment {
  entry: TimeEntry
  dateKey: string
  segmentStart: number
  segmentEnd: number
  /** 当天内起始分钟（0 ~ 1440） */
  startMinute: number
  /** 当天内结束分钟（0 ~ 1440） */
  endMinute: number
  /** 是否从前一天跨午夜延续而来 */
  isClippedStart: boolean
  /** 是否跨午夜延续到下一天 */
  isClippedEnd: boolean
}

/** 空白间隙区间 */
export interface TimeGap {
  start: number
  end: number
}

/** 将毫秒时间戳格式化为本地 YYYY-MM-DD */
export function toDateKey(ts: number): string {
  const d = new Date(ts)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** 解析 YYYY-MM-DD */
export function parseDateKey(dateKey: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateKey.split('-').map(Number)
  return { year: y, month: m, day: d }
}

/** 获取指定日期本地 00:00:00.000 的时间戳 */
export function getDayStartTs(dateKey: string): number {
  const { year, month, day } = parseDateKey(dateKey)
  return new Date(year, month - 1, day, 0, 0, 0, 0).getTime()
}

/** 获取指定日期次日本地 00:00:00.000 的时间戳 */
export function getDayEndTs(dateKey: string): number {
  const { year, month, day } = parseDateKey(dateKey)
  return new Date(year, month - 1, day + 1, 0, 0, 0, 0).getTime()
}

/** 对 dateKey 增减天数 */
export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const { year, month, day } = parseDateKey(dateKey)
  const d = new Date(year, month - 1, day + deltaDays, 12, 0, 0, 0)
  return toDateKey(d.getTime())
}

/** 获取指定日期所在周的 7 个 dateKey（默认周一为每周第一天） */
export function getWeekDateKeys(anchorDateKey: string, weekStartsOnMonday = true): string[] {
  const { year, month, day } = parseDateKey(anchorDateKey)
  const anchor = new Date(year, month - 1, day, 12, 0, 0, 0)
  const jsDay = anchor.getDay() // 0=周日, 1=周一 ... 6=周六
  const offset = weekStartsOnMonday ? (jsDay === 0 ? -6 : 1 - jsDay) : -jsDay
  const monday = new Date(year, month - 1, day + offset, 12, 0, 0, 0)
  const mondayKey = toDateKey(monday.getTime())
  return Array.from({ length: 7 }, (_, i) => addDaysToDateKey(mondayKey, i))
}

/** 获取指定日期所在月的全部 dateKey */
export function getMonthDateKeys(anchorDateKey: string): string[] {
  const { year, month } = parseDateKey(anchorDateKey)
  const daysInMonth = new Date(year, month, 0).getDate()
  return Array.from({ length: daysInMonth }, (_, i) => {
    const m = String(month).padStart(2, '0')
    const d = String(i + 1).padStart(2, '0')
    return `${year}-${m}-${d}`
  })
}

/** 格式化为 HH:mm（当处于次日 00:00 时可显示 24:00） */
export function formatTimeHHMM(ts: number, dayStartTs?: number): string {
  if (dayStartTs !== undefined) {
    const dayEndTs = dayStartTs + 24 * HOUR_MS
    if (Math.abs(ts - dayEndTs) < 1000) {
      return '24:00'
    }
  }
  const d = new Date(ts)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** 将时长格式化为可读中文或紧凑文本 */
export function formatDuration(ms: number): string {
  const totalMinutes = Math.max(0, Math.round(ms / MINUTE_MS))
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours === 0) return `${minutes} 分钟`
  if (minutes === 0) return `${hours} 小时`
  return `${hours} 小时 ${minutes} 分`
}

/** 紧凑时长显示（如 1h 30m 或 45m） */
export function formatDurationCompact(ms: number): string {
  const totalMinutes = Math.max(0, Math.round(ms / MINUTE_MS))
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours === 0) return `${minutes}m`
  if (minutes === 0) return `${hours}h`
  return `${hours}h ${minutes}m`
}

/** 计时器实时跳秒格式化（HH:MM:SS） */
export function formatElapsedClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/**
 * 将给定时间点吸附到指定分钟步长（基于当天 00:00 对齐，默认 15 分钟）
 */
export function snapTimestamp(ts: number, stepMinutes = SNAP_MINUTES): number {
  const dateKey = toDateKey(ts)
  const dayStart = getDayStartTs(dateKey)
  const stepMs = stepMinutes * MINUTE_MS
  const offset = ts - dayStart
  const snappedOffset = Math.round(offset / stepMs) * stepMs
  return dayStart + snappedOffset
}

/**
 * 将某天内的时间块投影为当天切片列表（支持跨午夜记录自动在 00:00 切断）
 */
export function getDaySegments(entries: TimeEntry[], dateKey: string): DaySegment[] {
  const dayStart = getDayStartTs(dateKey)
  const dayEnd = getDayEndTs(dateKey)
  const totalDayMinutes = (dayEnd - dayStart) / MINUTE_MS

  const segments: DaySegment[] = []
  for (const entry of entries) {
    if (entry.endTime <= dayStart || entry.startTime >= dayEnd) continue
    const segmentStart = Math.max(entry.startTime, dayStart)
    const segmentEnd = Math.min(entry.endTime, dayEnd)
    if (segmentEnd <= segmentStart) continue

    const startMinute = (segmentStart - dayStart) / MINUTE_MS
    const endMinute = Math.min(totalDayMinutes, (segmentEnd - dayStart) / MINUTE_MS)

    segments.push({
      entry,
      dateKey,
      segmentStart,
      segmentEnd,
      startMinute,
      endMinute,
      isClippedStart: entry.startTime < dayStart,
      isClippedEnd: entry.endTime > dayEnd,
    })
  }

  return segments.sort((a, b) => a.segmentStart - b.segmentStart)
}

/**
 * 查找与目标区间 [startTime, endTime) 存在严格重叠的所有记录
 * 注：端点相接（如 10:00 结束与 10:00 开始）不算重叠
 */
export function findOverlappingEntries(
  startTime: number,
  endTime: number,
  entries: TimeEntry[],
  excludeId?: string,
): TimeEntry[] {
  if (endTime <= startTime) return []
  return entries
    .filter((entry) => {
      if (excludeId && entry.id === excludeId) return false
      return startTime < entry.endTime && endTime > entry.startTime
    })
    .sort((a, b) => a.startTime - b.startTime)
}

/**
 * 计算包含目标时间点 ts 的合法空白间隙 [minBound, maxBound]
 * 用于拖拽创建或拉伸时，保证绝不穿越相邻时间块
 */
export function getGapBoundsAround(
  ts: number,
  entries: TimeEntry[],
  hardMin: number,
  hardMax: number,
  excludeId?: string,
): TimeGap {
  let minBound = hardMin
  let maxBound = hardMax

  for (const entry of entries) {
    if (excludeId && entry.id === excludeId) continue
    if (entry.endTime <= ts && entry.endTime > minBound) {
      minBound = entry.endTime
    }
    if (entry.startTime >= ts && entry.startTime < maxBound) {
      maxBound = entry.startTime
    }
  }

  return { start: minBound, end: maxBound }
}

/**
 * 在拖拽创建新块时，给定起始锚点 anchorTs 与当前指针 rawCurrentTs，
 * 结合已有记录间隙与最小吸附步长，返回严格不重叠且对齐的区间 [start, end]
 */
export function computeCreateDragRange(params: {
  anchorTs: number
  currentTs: number
  entries: TimeEntry[]
  dayStart: number
  dayEnd: number
  stepMinutes?: number
}): { startTime: number; endTime: number } | null {
  const { anchorTs, currentTs, entries, dayStart, dayEnd, stepMinutes = SNAP_MINUTES } = params
  const stepMs = stepMinutes * MINUTE_MS

  // 先检查锚点是否落在了已有时间块内部
  const anchorInside = entries.some((e) => anchorTs > e.startTime && anchorTs < e.endTime)
  if (anchorInside) return null

  const snappedAnchor = Math.max(dayStart, Math.min(dayEnd, snapTimestamp(anchorTs, stepMinutes)))
  const snappedCurrent = Math.max(dayStart, Math.min(dayEnd, snapTimestamp(currentTs, stepMinutes)))

  // 计算锚点所在空白间隙（若刚好卡在某块边缘，依据拖拽方向确定间隙）
  const probeTs = snappedCurrent >= snappedAnchor ? snappedAnchor + 1 : snappedAnchor - 1
  const gap = getGapBoundsAround(probeTs, entries, dayStart, dayEnd)

  // 如果空白间隙太小无法容纳哪怕 1 个最小单元
  if (gap.end - gap.start < MIN_ENTRY_DURATION_MS) return null

  let rawStart = Math.min(snappedAnchor, snappedCurrent)
  let rawEnd = Math.max(snappedAnchor, snappedCurrent)

  if (rawEnd - rawStart < stepMs) {
    // 拖拽距离不足一个步长时，朝拖拽方向扩展至少一个步长（并夹紧到间隙内）
    if (currentTs >= anchorTs) {
      rawStart = snappedAnchor
      rawEnd = Math.min(gap.end, rawStart + stepMs)
    } else {
      rawEnd = snappedAnchor
      rawStart = Math.max(gap.start, rawEnd - stepMs)
    }
  }

  const clampedStart = Math.max(gap.start, rawStart)
  const clampedEnd = Math.min(gap.end, rawEnd)
  if (clampedEnd <= clampedStart) return null

  return { startTime: clampedStart, endTime: clampedEnd }
}

/**
 * 计算移动已有时间块时的合法起止位置（保证不跨越或覆盖任何已有时间块）
 */
export function computeMoveDragRange(params: {
  entry: TimeEntry
  proposedStart: number
  entries: TimeEntry[]
  minBound: number
  maxBound: number
  stepMinutes?: number
}): { startTime: number; endTime: number } {
  const { entry, proposedStart, entries, minBound, maxBound, stepMinutes = SNAP_MINUTES } = params
  const duration = entry.endTime - entry.startTime
  const snappedStart = snapTimestamp(proposedStart, stepMinutes)
  const clampedStart = Math.max(minBound, Math.min(maxBound - duration, snappedStart))
  const clampedEnd = clampedStart + duration

  // 若建议区间完全无碰撞，直接返回
  const overlaps = findOverlappingEntries(clampedStart, clampedEnd, entries, entry.id)
  if (overlaps.length === 0) {
    return { startTime: clampedStart, endTime: clampedEnd }
  }

  // 否则枚举可用空白间隙，找一个能容纳 duration 且距离 clampedStart 最近的间隙
  const others = entries
    .filter((e) => e.id !== entry.id && e.endTime > minBound && e.startTime < maxBound)
    .sort((a, b) => a.startTime - b.startTime)

  const gaps: TimeGap[] = []
  let cursor = minBound
  for (const other of others) {
    const s = Math.max(minBound, other.startTime)
    const e = Math.min(maxBound, other.endTime)
    if (s > cursor) {
      gaps.push({ start: cursor, end: s })
    }
    if (e > cursor) {
      cursor = e
    }
  }
  if (cursor < maxBound) {
    gaps.push({ start: cursor, end: maxBound })
  }

  let bestStart = entry.startTime
  let bestDistance = Number.POSITIVE_INFINITY

  for (const gap of gaps) {
    if (gap.end - gap.start < duration) continue
    const candidate = Math.max(gap.start, Math.min(gap.end - duration, clampedStart))
    const dist = Math.abs(candidate - clampedStart)
    if (dist < bestDistance) {
      bestDistance = dist
      bestStart = candidate
    }
  }

  return {
    startTime: bestStart,
    endTime: bestStart + duration,
  }
}

/**
 * 计算拉伸时间块顶部或底部手柄时的合法起止位置
 */
export function computeResizeDragRange(params: {
  entry: TimeEntry
  edge: 'top' | 'bottom'
  proposedTs: number
  entries: TimeEntry[]
  minBound: number
  maxBound: number
  stepMinutes?: number
}): { startTime: number; endTime: number } {
  const { entry, edge, proposedTs, entries, minBound, maxBound, stepMinutes = SNAP_MINUTES } = params
  const stepMs = stepMinutes * MINUTE_MS
  const snapped = snapTimestamp(proposedTs, stepMinutes)

  // 找到紧邻的左右边界（用当前块中点探测所属可用区间）
  const mid = Math.floor((entry.startTime + entry.endTime) / 2)
  const gap = getGapBoundsAround(mid, entries, minBound, maxBound, entry.id)

  if (edge === 'top') {
    const maxStart = entry.endTime - stepMs
    const newStart = Math.max(gap.start, Math.min(maxStart, snapped))
    return { startTime: newStart, endTime: entry.endTime }
  } else {
    const minEnd = entry.startTime + stepMs
    const newEnd = Math.min(gap.end, Math.max(minEnd, snapped))
    return { startTime: entry.startTime, endTime: newEnd }
  }
}

export interface TimerConflictResolution {
  /** 需要新建的区间片段 */
  createRanges: Array<{ startTime: number; endTime: number }>
  /** 需要更新起止时间的已有记录 */
  updateEntries: TimeEntry[]
  /** 因被完全覆盖而需要拆分新建的右半段已有记录 */
  splitEntries: Array<Omit<TimeEntry, 'id' | 'createdAt' | 'updatedAt'>>
  /** 需要被删除的已有记录 ID */
  deleteIds: string[]
}

/**
 * 当辅助计时器停止并落库时，按用户选择的冲突解决策略生成数据库变更计划
 * - 'avoid': 自动避让已有时间块，仅填充空隙片段（保留 >= 1 分钟的片段）
 * - 'overwrite': 用新计时区间覆盖旧记录（支持部分裁切、中间劈开或完全删除旧记录）
 */
export function resolveTimerConflict(
  timerStart: number,
  timerEnd: number,
  existingEntries: TimeEntry[],
  mode: 'avoid' | 'overwrite',
): TimerConflictResolution {
  const overlaps = findOverlappingEntries(timerStart, timerEnd, existingEntries)
  if (overlaps.length === 0) {
    return {
      createRanges: timerEnd > timerStart ? [{ startTime: timerStart, endTime: timerEnd }] : [],
      updateEntries: [],
      splitEntries: [],
      deleteIds: [],
    }
  }

  if (mode === 'avoid') {
    const createRanges: Array<{ startTime: number; endTime: number }> = []
    let cursor = timerStart
    for (const item of overlaps) {
      if (item.startTime > cursor) {
        if (item.startTime - cursor >= MIN_ENTRY_DURATION_MS) {
          createRanges.push({ startTime: cursor, endTime: item.startTime })
        }
      }
      if (item.endTime > cursor) {
        cursor = item.endTime
      }
    }
    if (timerEnd > cursor && timerEnd - cursor >= MIN_ENTRY_DURATION_MS) {
      createRanges.push({ startTime: cursor, endTime: timerEnd })
    }
    return { createRanges, updateEntries: [], splitEntries: [], deleteIds: [] }
  }

  // mode === 'overwrite'
  const updateEntries: TimeEntry[] = []
  const splitEntries: Array<Omit<TimeEntry, 'id' | 'createdAt' | 'updatedAt'>> = []
  const deleteIds: string[] = []
  const now = Date.now()

  for (const old of overlaps) {
    const keepLeft = old.startTime < timerStart && timerStart - old.startTime >= MIN_ENTRY_DURATION_MS
    const keepRight = old.endTime > timerEnd && old.endTime - timerEnd >= MIN_ENTRY_DURATION_MS

    if (!keepLeft && !keepRight) {
      deleteIds.push(old.id)
    } else if (keepLeft && !keepRight) {
      updateEntries.push({ ...old, endTime: timerStart, updatedAt: now })
    } else if (!keepLeft && keepRight) {
      updateEntries.push({ ...old, startTime: timerEnd, updatedAt: now })
    } else {
      // 新计时恰好落在一整条较长旧记录的中间：保留左半段更新原记录，右半段拆出新记录
      updateEntries.push({ ...old, endTime: timerStart, updatedAt: now })
      splitEntries.push({
        title: old.title,
        categoryId: old.categoryId,
        tags: [...old.tags],
        note: old.note,
        startTime: timerEnd,
        endTime: old.endTime,
        source: old.source,
      })
    }
  }

  return {
    createRanges: [{ startTime: timerStart, endTime: timerEnd }],
    updateEntries,
    splitEntries,
    deleteIds,
  }
}
