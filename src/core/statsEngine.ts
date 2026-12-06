import type { Category, TimeEntry } from '../types/time'
import { getDaySegments, getDayEndTs, getDayStartTs } from './timeEngine'

export interface CategoryStatItem {
  categoryId: string
  categoryName: string
  color: string
  durationMs: number
  percentage: number
}

export interface TagStatItem {
  tag: string
  durationMs: number
  count: number
}

export interface DailyTrendItem {
  dateKey: string
  totalMs: number
  byCategory: Record<string, number>
}

export interface RangeStatsResult {
  totalRecordedMs: number
  totalAvailableMs: number
  categoryStats: CategoryStatItem[]
  tagStats: TagStatItem[]
  dailyTrends: DailyTrendItem[]
}

/**
 * 统计单日各分类耗时（供日视图侧栏实时使用）
 */
export function computeDaySummary(
  entries: TimeEntry[],
  categories: Category[],
  dateKey: string,
): {
  totalMs: number
  untrackedMs: number
  categoryStats: CategoryStatItem[]
} {
  const segments = getDaySegments(entries, dateKey)
  const dayTotalCapacity = getDayEndTs(dateKey) - getDayStartTs(dateKey)
  const catMap = new Map(categories.map((c) => [c.id, c]))
  const durationMap = new Map<string, number>()

  let totalMs = 0
  for (const seg of segments) {
    const dur = seg.segmentEnd - seg.segmentStart
    totalMs += dur
    durationMap.set(seg.entry.categoryId, (durationMap.get(seg.entry.categoryId) ?? 0) + dur)
  }

  const categoryStats: CategoryStatItem[] = Array.from(durationMap.entries())
    .map(([categoryId, durationMs]) => {
      const cat = catMap.get(categoryId)
      return {
        categoryId,
        categoryName: cat?.name ?? '未分类',
        color: cat?.color ?? '#94a3b8',
        durationMs,
        percentage: totalMs > 0 ? (durationMs / totalMs) * 100 : 0,
      }
    })
    .sort((a, b) => b.durationMs - a.durationMs)

  return {
    totalMs,
    untrackedMs: Math.max(0, dayTotalCapacity - totalMs),
    categoryStats,
  }
}

/**
 * 统计连续多个自然日（日/周/月）的分类占比、每日趋势与标签排行
 */
export function computeRangeStats(
  entries: TimeEntry[],
  categories: Category[],
  dateKeys: string[],
): RangeStatsResult {
  const catMap = new Map(categories.map((c) => [c.id, c]))
  const catTotals = new Map<string, number>()
  const tagTotals = new Map<string, { durationMs: number; entryIds: Set<string> }>()
  const dailyTrends: DailyTrendItem[] = []

  let totalRecordedMs = 0
  let totalAvailableMs = 0

  for (const dateKey of dateKeys) {
    totalAvailableMs += getDayEndTs(dateKey) - getDayStartTs(dateKey)
    const segments = getDaySegments(entries, dateKey)
    const byCategory: Record<string, number> = {}
    let dayTotal = 0

    for (const seg of segments) {
      const dur = seg.segmentEnd - seg.segmentStart
      dayTotal += dur
      totalRecordedMs += dur

      const cid = seg.entry.categoryId
      byCategory[cid] = (byCategory[cid] ?? 0) + dur
      catTotals.set(cid, (catTotals.get(cid) ?? 0) + dur)

      for (const rawTag of seg.entry.tags) {
        const tag = rawTag.trim()
        if (!tag) continue
        const prev = tagTotals.get(tag) ?? { durationMs: 0, entryIds: new Set<string>() }
        prev.durationMs += dur
        prev.entryIds.add(seg.entry.id)
        tagTotals.set(tag, prev)
      }
    }

    dailyTrends.push({ dateKey, totalMs: dayTotal, byCategory })
  }

  const categoryStats: CategoryStatItem[] = Array.from(catTotals.entries())
    .map(([categoryId, durationMs]) => {
      const cat = catMap.get(categoryId)
      return {
        categoryId,
        categoryName: cat?.name ?? '未分类',
        color: cat?.color ?? '#94a3b8',
        durationMs,
        percentage: totalRecordedMs > 0 ? (durationMs / totalRecordedMs) * 100 : 0,
      }
    })
    .sort((a, b) => b.durationMs - a.durationMs)

  const tagStats: TagStatItem[] = Array.from(tagTotals.entries())
    .map(([tag, info]) => ({
      tag,
      durationMs: info.durationMs,
      count: info.entryIds.size,
    }))
    .sort((a, b) => b.durationMs - a.durationMs)

  return {
    totalRecordedMs,
    totalAvailableMs,
    categoryStats,
    tagStats,
    dailyTrends,
  }
}
