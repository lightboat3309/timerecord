import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Hash, PieChart, BarChart2 } from 'lucide-react'
import type { Category, TimeEntry } from '../types/time'
import {
  addDaysToDateKey,
  formatDuration,
  formatDurationCompact,
  getMonthDateKeys,
  getWeekDateKeys,
  parseDateKey,
  toDateKey,
} from '../core/timeEngine'
import { computeRangeStats } from '../core/statsEngine'

type StatsRangeMode = 'day' | 'week' | 'month'

interface StatsViewProps {
  entries: TimeEntry[]
  categories: Category[]
  anchorDateKey: string
  onChangeAnchorDateKey: (dateKey: string) => void
}

function shiftMonthDateKey(dateKey: string, deltaMonths: number): string {
  const { year, month } = parseDateKey(dateKey)
  const d = new Date(year, month - 1 + deltaMonths, 1, 12, 0, 0)
  return toDateKey(d.getTime())
}

/**
 * 独立统计复盘页（支持日/周/月切换、环形占比图、每日趋势柱状图与标签排行）
 */
export function StatsView({
  entries,
  categories,
  anchorDateKey,
  onChangeAnchorDateKey,
}: StatsViewProps) {
  const [rangeMode, setRangeMode] = useState<StatsRangeMode>('week')
  const [hoveredDayKey, setHoveredDayKey] = useState<string | null>(null)

  const dateKeys = useMemo(() => {
    if (rangeMode === 'day') return [anchorDateKey]
    if (rangeMode === 'week') return getWeekDateKeys(anchorDateKey, true)
    return getMonthDateKeys(anchorDateKey)
  }, [rangeMode, anchorDateKey])

  const stats = useMemo(
    () => computeRangeStats(entries, categories, dateKeys),
    [entries, categories, dateKeys],
  )

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])

  const rangeTitle = useMemo(() => {
    if (rangeMode === 'day') return anchorDateKey
    if (rangeMode === 'week') return `${dateKeys[0]} ~ ${dateKeys[dateKeys.length - 1]}`
    const { year, month } = parseDateKey(anchorDateKey)
    return `${year} 年 ${month} 月`
  }, [rangeMode, anchorDateKey, dateKeys])

  const handleStep = (dir: -1 | 1) => {
    if (rangeMode === 'day') {
      onChangeAnchorDateKey(addDaysToDateKey(anchorDateKey, dir))
    } else if (rangeMode === 'week') {
      onChangeAnchorDateKey(addDaysToDateKey(anchorDateKey, dir * 7))
    } else {
      onChangeAnchorDateKey(shiftMonthDateKey(anchorDateKey, dir))
    }
  }

  const avgDailyMs = dateKeys.length > 0 ? stats.totalRecordedMs / dateKeys.length : 0
  const maxDayTotalMs = Math.max(
    1,
    ...stats.dailyTrends.map((d) => d.totalMs),
  )

  // 计算环形图 SVG 圆弧参数
  const donutSegments = useMemo(() => {
    const radius = 56
    const circumference = 2 * Math.PI * radius
    let offset = 0
    return stats.categoryStats.map((item) => {
      const length = (item.percentage / 100) * circumference
      const seg = {
        ...item,
        dasharray: `${length} ${circumference - length}`,
        dashoffset: -offset,
      }
      offset += length
      return seg
    })
  }, [stats.categoryStats])

  const hoveredDay = hoveredDayKey
    ? stats.dailyTrends.find((d) => d.dateKey === hoveredDayKey)
    : null

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[var(--bg-canvas)]">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* 顶部区间控制器 */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl p-1 bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
            {(
              [
                { id: 'day', label: '按日' },
                { id: 'week', label: '按周' },
                { id: 'month', label: '按月' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRangeMode(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition cursor-pointer ${
                  rangeMode === tab.id
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleStep(-1)}
              className="p-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] cursor-pointer"
              aria-label="上一区间"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-sm font-medium font-mono px-2">{rangeTitle}</span>
            <button
              type="button"
              onClick={() => handleStep(1)}
              className="p-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] cursor-pointer"
              aria-label="下一区间"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onChangeAnchorDateKey(toDateKey(Date.now()))}
              className="px-2.5 py-1.5 rounded-lg text-xs border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] cursor-pointer"
            >
              回到今天
            </button>
          </div>
        </div>

        {/* 核心指标卡片 */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-1">
            <div className="text-xs text-[var(--text-secondary)]">区间总记录时长</div>
            <div className="text-lg sm:text-xl font-semibold font-mono">
              {formatDuration(stats.totalRecordedMs)}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-1">
            <div className="text-xs text-[var(--text-secondary)]">日均记录时长</div>
            <div className="text-lg sm:text-xl font-semibold font-mono">
              {formatDuration(avgDailyMs)}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-1">
            <div className="text-xs text-[var(--text-secondary)]">主要投入分类</div>
            <div className="text-lg sm:text-xl font-semibold truncate">
              {stats.categoryStats[0]?.categoryName ?? '暂无'}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-1">
            <div className="text-xs text-[var(--text-secondary)]">时间覆盖率</div>
            <div className="text-lg sm:text-xl font-semibold font-mono">
              {stats.totalAvailableMs > 0
                ? `${Math.round((stats.totalRecordedMs / stats.totalAvailableMs) * 100)}%`
                : '0%'}
            </div>
          </div>
        </div>

        {/* 分类占比环形图 + 每日趋势柱状图 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* 分类占比 */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <PieChart className="w-4 h-4 text-[var(--accent-primary)]" />
              <span>分类耗时占比</span>
            </div>

            {stats.categoryStats.length === 0 ? (
              <div className="h-52 flex items-center justify-center text-xs text-[var(--text-muted)]">
                当前时间范围内暂无记录
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row items-center gap-6">
                <div className="relative w-40 h-40 shrink-0">
                  <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
                    <circle
                      cx="70"
                      cy="70"
                      r="56"
                      fill="none"
                      stroke="var(--border-subtle)"
                      strokeWidth="16"
                    />
                    {donutSegments.map((seg) => (
                      <circle
                        key={seg.categoryId}
                        cx="70"
                        cy="70"
                        r="56"
                        fill="none"
                        stroke={seg.color}
                        strokeWidth="16"
                        strokeDasharray={seg.dasharray}
                        strokeDashoffset={seg.dashoffset}
                      />
                    ))}
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-[11px] text-[var(--text-muted)]">总计</span>
                    <span className="text-sm font-semibold font-mono">
                      {formatDurationCompact(stats.totalRecordedMs)}
                    </span>
                  </div>
                </div>

                <div className="flex-1 w-full space-y-2.5">
                  {stats.categoryStats.map((item) => (
                    <div key={item.categoryId} className="flex items-center justify-between text-xs gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="font-medium truncate">{item.categoryName}</span>
                      </div>
                      <div className="font-mono text-[var(--text-secondary)] shrink-0">
                        {formatDuration(item.durationMs)} · {item.percentage.toFixed(1)}%
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 每日趋势堆叠柱状图 */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <BarChart2 className="w-4 h-4 text-[var(--accent-primary)]" />
                <span>每日耗时趋势</span>
              </div>
              <span className="text-xs font-mono text-[var(--text-secondary)]">
                {hoveredDay
                  ? `${hoveredDay.dateKey} · ${formatDuration(hoveredDay.totalMs)}`
                  : '悬停或点击柱条查看详情'}
              </span>
            </div>

            <div className="h-52 flex items-end gap-1 sm:gap-1.5 pt-4 pb-1 border-b border-[var(--border-subtle)]">
              {stats.dailyTrends.map((day) => {
                const heightPct = (day.totalMs / maxDayTotalMs) * 100
                const segments = Object.entries(day.byCategory).filter(([, dur]) => dur > 0)
                const shortLabel = day.dateKey.slice(5)

                return (
                  <button
                    key={day.dateKey}
                    type="button"
                    onMouseEnter={() => setHoveredDayKey(day.dateKey)}
                    onClick={() => setHoveredDayKey(day.dateKey)}
                    className="flex-1 h-full flex flex-col items-center justify-end group cursor-pointer min-w-0"
                    title={`${day.dateKey}: ${formatDuration(day.totalMs)}`}
                  >
                    <div
                      className="w-full max-w-[26px] rounded-t-md overflow-hidden flex flex-col-reverse transition-all group-hover:opacity-90"
                      style={{ height: `${Math.max(day.totalMs > 0 ? 4 : 0, heightPct)}%` }}
                    >
                      {segments.map(([cid, dur]) => {
                        const segPct = day.totalMs > 0 ? (dur / day.totalMs) * 100 : 0
                        return (
                          <div
                            key={cid}
                            style={{
                              height: `${segPct}%`,
                              backgroundColor: catMap.get(cid)?.color ?? '#94a3b8',
                            }}
                          />
                        )
                      })}
                    </div>
                    {(rangeMode !== 'month' || Number(day.dateKey.slice(8)) % 5 === 1) && (
                      <span className="mt-1.5 text-[10px] font-mono text-[var(--text-muted)] truncate w-full text-center">
                        {shortLabel}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* 标签耗时排行 */}
        <div className="p-4 sm:p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-3">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Hash className="w-4 h-4 text-[var(--accent-primary)]" />
            <span>标签耗时排行</span>
          </div>

          {stats.tagStats.length === 0 ? (
            <div className="text-xs text-[var(--text-muted)] py-4 text-center">
              当前时间范围暂无带标签的记录
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {stats.tagStats.map((t) => (
                <div
                  key={t.tag}
                  className="px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-between text-xs"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-medium truncate">#{t.tag}</span>
                    <span className="text-[11px] text-[var(--text-muted)]">({t.count}次)</span>
                  </div>
                  <span className="font-mono text-[var(--text-secondary)] shrink-0">
                    {formatDuration(t.durationMs)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
