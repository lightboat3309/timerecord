import { describe, it, expect } from 'vitest'
import type { Category, TimeEntry } from '../../types/time'
import {
  MINUTE_MS,
  HOUR_MS,
  getDayStartTs,
  getDayEndTs,
  snapTimestamp,
  getDaySegments,
  findOverlappingEntries,
  computeCreateDragRange,
  computeMoveDragRange,
  computeResizeDragRange,
  resolveTimerConflict,
  getWeekDateKeys,
} from '../timeEngine'
import { computeDaySummary, computeRangeStats } from '../statsEngine'

function makeEntry(
  id: string,
  startHour: number,
  endHour: number,
  dateKey = '2026-12-06',
  categoryId = 'work',
  tags: string[] = [],
): TimeEntry {
  const dayStart = getDayStartTs(dateKey)
  return {
    id,
    title: `Task ${id}`,
    categoryId,
    tags,
    note: '',
    startTime: dayStart + startHour * HOUR_MS,
    endTime: dayStart + endHour * HOUR_MS,
    source: 'timeline',
    createdAt: dayStart,
    updatedAt: dayStart,
  }
}

describe('timeEngine 核心时间算法', () => {
  it('15 分钟吸附对齐准确', () => {
    const dayStart = getDayStartTs('2026-12-06')
    const ts1007 = dayStart + 10 * HOUR_MS + 7 * MINUTE_MS
    const ts1008 = dayStart + 10 * HOUR_MS + 8 * MINUTE_MS
    expect(snapTimestamp(ts1007)).toBe(dayStart + 10 * HOUR_MS)
    expect(snapTimestamp(ts1008)).toBe(dayStart + 10 * HOUR_MS + 15 * MINUTE_MS)
  })

  it('跨午夜事件能按 00:00 边界正确切片到前后两天', () => {
    const dec6Start = getDayStartTs('2026-12-06')
    const dec7Start = getDayStartTs('2026-12-07')
    const crossNight: TimeEntry = {
      id: 'night',
      title: '熬夜编码',
      categoryId: 'work',
      tags: ['深度'],
      note: '',
      startTime: dec6Start + 23 * HOUR_MS,
      endTime: dec7Start + 1.5 * HOUR_MS,
      source: 'timeline',
      createdAt: dec6Start,
      updatedAt: dec6Start,
    }

    const seg6 = getDaySegments([crossNight], '2026-12-06')
    expect(seg6).toHaveLength(1)
    expect(seg6[0].startMinute).toBe(23 * 60)
    expect(seg6[0].endMinute).toBe(24 * 60)
    expect(seg6[0].isClippedStart).toBe(false)
    expect(seg6[0].isClippedEnd).toBe(true)

    const seg7 = getDaySegments([crossNight], '2026-12-07')
    expect(seg7).toHaveLength(1)
    expect(seg7[0].startMinute).toBe(0)
    expect(seg7[0].endMinute).toBe(90)
    expect(seg7[0].isClippedStart).toBe(true)
    expect(seg7[0].isClippedEnd).toBe(false)
  })

  it('严格互斥：端点相接不算重叠，内部交叉算重叠', () => {
    const existing = [makeEntry('e1', 9, 10), makeEntry('e2', 11, 12)]
    const dayStart = getDayStartTs('2026-12-06')

    // 10:00 ~ 11:00 恰好填满中间空隙，不重叠
    expect(findOverlappingEntries(dayStart + 10 * HOUR_MS, dayStart + 11 * HOUR_MS, existing)).toHaveLength(0)

    // 9:30 ~ 10:30 与 e1 重叠
    expect(findOverlappingEntries(dayStart + 9.5 * HOUR_MS, dayStart + 10.5 * HOUR_MS, existing)).toHaveLength(1)
  })

  it('拖拽创建新时间块时，不会穿透已有时间块', () => {
    const dayStart = getDayStartTs('2026-12-06')
    const dayEnd = getDayEndTs('2026-12-06')
    const existing = [makeEntry('e1', 12, 13)]

    // 从 10:00 向下拉过头到了 14:00，必须自动卡在 12:00 之前
    const range = computeCreateDragRange({
      anchorTs: dayStart + 10 * HOUR_MS,
      currentTs: dayStart + 14 * HOUR_MS,
      entries: existing,
      dayStart,
      dayEnd,
    })
    expect(range).toEqual({
      startTime: dayStart + 10 * HOUR_MS,
      endTime: dayStart + 12 * HOUR_MS,
    })
  })

  it('移动时间块与拉伸边界均保持严格不重叠', () => {
    const dayStart = getDayStartTs('2026-12-06')
    const dayEnd = getDayEndTs('2026-12-06')
    const e1 = makeEntry('e1', 9, 10)
    const e2 = makeEntry('e2', 11, 12)

    // 尝试将 e1 移动到 10:30（时长 1h 会撞到 e2 的 11:00），应回退到空白隙 [10:00, 11:00]
    const moved = computeMoveDragRange({
      entry: e1,
      proposedStart: dayStart + 10.5 * HOUR_MS,
      entries: [e1, e2],
      minBound: dayStart,
      maxBound: dayEnd,
    })
    expect(moved).toEqual({
      startTime: dayStart + 10 * HOUR_MS,
      endTime: dayStart + 11 * HOUR_MS,
    })

    // 尝试向下拉伸 e1 直到 13:00，应止步于 e2 的起点 11:00
    const resized = computeResizeDragRange({
      entry: e1,
      edge: 'bottom',
      proposedTs: dayStart + 13 * HOUR_MS,
      entries: [e1, e2],
      minBound: dayStart,
      maxBound: dayEnd,
    })
    expect(resized).toEqual({
      startTime: dayStart + 9 * HOUR_MS,
      endTime: dayStart + 11 * HOUR_MS,
    })
  })

  it('计时器停止冲突：避让模式仅填充空隙，覆盖模式能裁切或拆分旧记录', () => {
    const dayStart = getDayStartTs('2026-12-06')
    // 已有 09:00-12:00 大长块
    const longOld = makeEntry('old1', 9, 12, '2026-12-06', 'study', ['英语'])
    // 计时区间 10:00-11:00 恰好在中间
    const avoidPlan = resolveTimerConflict(
      dayStart + 10 * HOUR_MS,
      dayStart + 11 * HOUR_MS,
      [longOld],
      'avoid',
    )
    expect(avoidPlan.createRanges).toHaveLength(0)

    const overwritePlan = resolveTimerConflict(
      dayStart + 10 * HOUR_MS,
      dayStart + 11 * HOUR_MS,
      [longOld],
      'overwrite',
    )
    expect(overwritePlan.createRanges).toEqual([
      { startTime: dayStart + 10 * HOUR_MS, endTime: dayStart + 11 * HOUR_MS },
    ])
    expect(overwritePlan.updateEntries).toHaveLength(1)
    expect(overwritePlan.updateEntries[0].startTime).toBe(dayStart + 9 * HOUR_MS)
    expect(overwritePlan.updateEntries[0].endTime).toBe(dayStart + 10 * HOUR_MS)
    expect(overwritePlan.splitEntries).toHaveLength(1)
    expect(overwritePlan.splitEntries[0].startTime).toBe(dayStart + 11 * HOUR_MS)
    expect(overwritePlan.splitEntries[0].endTime).toBe(dayStart + 12 * HOUR_MS)

    // 避让模式在部分空白下应切出可用空隙
    const partialOld = makeEntry('old2', 9.5, 10.5)
    const avoidPartial = resolveTimerConflict(
      dayStart + 9 * HOUR_MS,
      dayStart + 11 * HOUR_MS,
      [partialOld],
      'avoid',
    )
    expect(avoidPartial.createRanges).toEqual([
      { startTime: dayStart + 9 * HOUR_MS, endTime: dayStart + 9.5 * HOUR_MS },
      { startTime: dayStart + 10.5 * HOUR_MS, endTime: dayStart + 11 * HOUR_MS },
    ])
  })

  it('周日期列表与统计引擎准确归集跨午夜时长与标签', () => {
    // 2026-12-06 是周日，以周一为起点应返回 2026-11-30 ~ 2026-12-06
    const weekKeys = getWeekDateKeys('2026-12-06', true)
    expect(weekKeys[0]).toBe('2026-11-30')
    expect(weekKeys[6]).toBe('2026-12-06')

    const categories: Category[] = [
      { id: 'work', name: '工作', color: '#3b82f6', icon: 'Briefcase', order: 0 },
      { id: 'rest', name: '休息', color: '#10b981', icon: 'Coffee', order: 1 },
    ]
    const dec6 = getDayStartTs('2026-12-06')
    const dec7 = getDayStartTs('2026-12-07')
    const entries: TimeEntry[] = [
      makeEntry('a', 9, 11, '2026-12-06', 'work', ['编码']),
      {
        id: 'b',
        title: '跨夜休息',
        categoryId: 'rest',
        tags: ['睡眠'],
        note: '',
        startTime: dec6 + 23 * HOUR_MS,
        endTime: dec7 + 2 * HOUR_MS,
        source: 'timeline',
        createdAt: dec6,
        updatedAt: dec6,
      },
    ]

    const day6Summary = computeDaySummary(entries, categories, '2026-12-06')
    // 2h 工作 + 1h 休息 = 3h
    expect(day6Summary.totalMs).toBe(3 * HOUR_MS)

    const rangeStats = computeRangeStats(entries, categories, ['2026-12-06', '2026-12-07'])
    // 2h 工作 + 3h 休息 = 5h
    expect(rangeStats.totalRecordedMs).toBe(5 * HOUR_MS)
    expect(rangeStats.tagStats[0]).toEqual({ tag: '睡眠', durationMs: 3 * HOUR_MS, count: 1 })
  })
})
