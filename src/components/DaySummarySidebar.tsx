import { useEffect, useMemo, useState } from 'react'
import { Check, FileText, PieChart } from 'lucide-react'
import type { Category, DailyNote, TimeEntry } from '../types/time'
import { computeDaySummary } from '../core/statsEngine'
import { formatDuration } from '../core/timeEngine'

interface DaySummarySidebarProps {
  dateKey: string
  entries: TimeEntry[]
  categories: Category[]
  dailyNote: DailyNote | undefined
  onSaveDailyNote: (dateKey: string, content: string) => void
}

/**
 * 日视图右侧实时汇总与每日一句话复盘小结面板
 */
export function DaySummarySidebar({
  dateKey,
  entries,
  categories,
  dailyNote,
  onSaveDailyNote,
}: DaySummarySidebarProps) {
  const summary = useMemo(
    () => computeDaySummary(entries, categories, dateKey),
    [entries, categories, dateKey],
  )

  const [noteText, setNoteText] = useState(dailyNote?.content ?? '')
  const [savedTip, setSavedTip] = useState(false)

  useEffect(() => {
    setNoteText(dailyNote?.content ?? '')
    setSavedTip(false)
  }, [dateKey, dailyNote?.content])

  const handleSaveNote = () => {
    const trimmed = noteText.trim()
    if (trimmed === (dailyNote?.content ?? '')) return
    onSaveDailyNote(dateKey, trimmed)
    setSavedTip(true)
    window.setTimeout(() => setSavedTip(false), 1800)
  }

  const coveragePercent = Math.min(
    100,
    Math.round((summary.totalMs / (24 * 3600 * 1000)) * 100),
  )

  return (
    <div className="flex flex-col gap-5 p-4 bg-[var(--bg-surface)] h-full overflow-y-auto">
      {/* 当天记录概览 */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <PieChart className="w-4 h-4 text-[var(--accent-primary)]" />
            <span>当日分布（{dateKey}）</span>
          </div>
          <span className="text-xs font-mono text-[var(--text-secondary)]">
            {coveragePercent}% / 24h
          </span>
        </div>

        <div className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-2">
          <div className="flex items-baseline justify-between">
            <span className="text-xs text-[var(--text-secondary)]">已记录总计</span>
            <span className="text-base font-semibold font-mono">
              {formatDuration(summary.totalMs)}
            </span>
          </div>

          {/* 堆叠比例条 */}
          <div className="h-2.5 w-full rounded-full bg-[var(--bg-surface)] overflow-hidden flex">
            {summary.categoryStats.map((item) => {
              const dayPct = (item.durationMs / (24 * 3600 * 1000)) * 100
              return (
                <div
                  key={item.categoryId}
                  style={{ width: `${dayPct}%`, backgroundColor: item.color }}
                  title={`${item.categoryName}: ${formatDuration(item.durationMs)}`}
                />
              )
            })}
          </div>

          <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
            <span>空白未记录</span>
            <span className="font-mono">{formatDuration(summary.untrackedMs)}</span>
          </div>
        </div>

        {/* 各分类明细 */}
        {summary.categoryStats.length === 0 ? (
          <div className="text-xs text-[var(--text-muted)] text-center py-4 border border-dashed border-[var(--border-subtle)] rounded-xl">
            当天暂无记录，在时间轴上拖拽或开启计时即可录入
          </div>
        ) : (
          <div className="space-y-2">
            {summary.categoryStats.map((item) => (
              <div key={item.categoryId} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="font-medium">{item.categoryName}</span>
                  </div>
                  <div className="font-mono text-[var(--text-secondary)]">
                    {formatDuration(item.durationMs)}{' '}
                    <span className="text-[var(--text-muted)]">
                      ({Math.round(item.percentage)}%)
                    </span>
                  </div>
                </div>
                <div className="h-1.5 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${item.percentage}%`,
                      backgroundColor: item.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 每日一句话 / 复盘小结 */}
      <section className="space-y-2 pt-3 border-t border-[var(--border-subtle)]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <FileText className="w-4 h-4 text-[var(--accent-primary)]" />
            <span>每日小结</span>
          </div>
          {savedTip && (
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-500">
              <Check className="w-3 h-3" />
              已保存
            </span>
          )}
        </div>
        <textarea
          rows={4}
          value={noteText}
          onChange={(e) => setNoteText(e.target.value)}
          onBlur={handleSaveNote}
          placeholder="记录今天的一句话复盘、收获或明日改进点..."
          className="w-full px-3 py-2 rounded-xl text-xs leading-relaxed bg-[var(--bg-elevated)] border border-[var(--border-subtle)] focus:outline-none focus:border-[var(--accent-primary)] resize-none"
        />
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleSaveNote}
            className="px-2.5 py-1 rounded-md text-xs border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--accent-primary)] cursor-pointer"
          >
            保存小结
          </button>
        </div>
      </section>
    </div>
  )
}
