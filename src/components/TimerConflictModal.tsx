import { AlertTriangle, Layers, Replace, SlidersHorizontal, Trash2 } from 'lucide-react'
import type { TimeEntry } from '../types/time'
import { formatDuration, formatTimeHHMM, resolveTimerConflict } from '../core/timeEngine'

interface TimerConflictModalProps {
  open: boolean
  pending: {
    title: string
    categoryId: string
    tags: string[]
    startTime: number
    endTime: number
  } | null
  overlappingEntries: TimeEntry[]
  onAvoidFill: () => void
  onOverwrite: () => void
  onManualAdjust: () => void
  onDiscard: () => void
}

/**
 * 辅助计时器结束发生时间重叠时的微调确认弹窗
 */
export function TimerConflictModal({
  open,
  pending,
  overlappingEntries,
  onAvoidFill,
  onOverwrite,
  onManualAdjust,
  onDiscard,
}: TimerConflictModalProps) {
  if (!open || !pending) return null

  const avoidPreview = resolveTimerConflict(
    pending.startTime,
    pending.endTime,
    overlappingEntries,
    'avoid',
  )
  const avoidTotalMs = avoidPreview.createRanges.reduce(
    (sum, r) => sum + (r.endTime - r.startTime),
    0,
  )

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[1px]">
      <div className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-2xl p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl bg-amber-500/15 text-amber-500 shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold">计时区间与已有记录重叠</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              本次计时「{pending.title}」（{formatTimeHHMM(pending.startTime)}–
              {formatTimeHHMM(pending.endTime)}，共{' '}
              {formatDuration(pending.endTime - pending.startTime)}）与以下{' '}
              {overlappingEntries.length} 条记录时间交叉：
            </p>
          </div>
        </div>

        <div className="max-h-32 overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)] text-xs">
          {overlappingEntries.map((item) => (
            <div key={item.id} className="px-3 py-2 flex items-center justify-between gap-2">
              <span className="font-medium truncate">{item.title}</span>
              <span className="font-mono text-[var(--text-secondary)] shrink-0">
                {formatTimeHHMM(item.startTime)}–{formatTimeHHMM(item.endTime)}
              </span>
            </div>
          ))}
        </div>

        <div className="space-y-2">
          <button
            type="button"
            disabled={avoidPreview.createRanges.length === 0}
            onClick={onAvoidFill}
            className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent-primary)] disabled:opacity-45 text-left cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <Layers className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              <div>
                <div className="text-sm font-medium">自动避让，仅填充空隙</div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  {avoidPreview.createRanges.length > 0
                    ? `将生成 ${avoidPreview.createRanges.length} 段空隙记录（合计 ${formatDuration(avoidTotalMs)}）`
                    : '计时区间已完全被已有记录占满，无可用空隙'}
                </div>
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onOverwrite}
            className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-amber-500 text-left cursor-pointer"
          >
            <Replace className="w-4 h-4 text-amber-500 shrink-0" />
            <div>
              <div className="text-sm font-medium">覆盖冲突时段</div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                保留本次完整计时，自动裁切或拆分被覆盖的旧记录
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onManualAdjust}
            className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent-primary)] text-left cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
            <div>
              <div className="text-sm font-medium">手动微调起止时间</div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                打开编辑面板自行修改时段后再保存
              </div>
            </div>
          </button>
        </div>

        <div className="pt-1 flex justify-end">
          <button
            type="button"
            onClick={onDiscard}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs text-red-500 hover:bg-red-500/10 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>放弃本次计时</span>
          </button>
        </div>
      </div>
    </div>
  )
}
