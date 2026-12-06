import { useEffect, useState } from 'react'
import { Play, Square, X, Plus, Trash2, Bookmark } from 'lucide-react'
import type { ActiveTimerState, Category, TimerPreset } from '../types/time'
import { generateId } from '../core/id'
import { formatElapsedClock } from '../core/timeEngine'
import { CategoryIcon } from './CategoryIcon'

interface TimerBarProps {
  activeTimer: ActiveTimerState | null
  categories: Category[]
  presets: TimerPreset[]
  onStartTimer: (payload: { title: string; categoryId: string; tags: string[] }) => void
  onUpdateActiveTimer: (patch: Partial<ActiveTimerState>) => void
  onStopTimer: () => void
  onDiscardTimer: () => void
  onSavePresets: (presets: TimerPreset[]) => void
}

/**
 * 顶部辅助计时器栏（支持一键预设模板、持久化恢复计时、网页标题实时跳秒）
 */
export function TimerBar({
  activeTimer,
  categories,
  presets,
  onStartTimer,
  onUpdateActiveTimer,
  onStopTimer,
  onDiscardTimer,
  onSavePresets,
}: TimerBarProps) {
  const [draftTitle, setDraftTitle] = useState('')
  const [draftCategoryId, setDraftCategoryId] = useState(categories[0]?.id ?? 'work')
  const [nowTs, setNowTs] = useState(() => Date.now())
  const [managingPresets, setManagingPresets] = useState(false)
  const [newPresetTitle, setNewPresetTitle] = useState('')
  const [newPresetCatId, setNewPresetCatId] = useState(categories[0]?.id ?? 'work')

  useEffect(() => {
    if (!categories.some((c) => c.id === draftCategoryId) && categories[0]) {
      setDraftCategoryId(categories[0].id)
    }
    if (!categories.some((c) => c.id === newPresetCatId) && categories[0]) {
      setNewPresetCatId(categories[0].id)
    }
  }, [categories, draftCategoryId, newPresetCatId])

  useEffect(() => {
    if (!activeTimer) {
      document.title = 'TimeLog · 个人时间记录'
      return
    }

    const sync = () => {
      const current = Date.now()
      setNowTs(current)
      document.title = `${formatElapsedClock(current - activeTimer.startedAt)} · ${activeTimer.title || '计时中'} | TimeLog`
    }

    sync()
    const id = window.setInterval(sync, 1000)
    return () => {
      window.clearInterval(id)
    }
  }, [activeTimer])

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault()
    const cat = categories.find((c) => c.id === draftCategoryId) ?? categories[0]
    onStartTimer({
      title: draftTitle.trim() || cat?.name || '专注事项',
      categoryId: cat?.id ?? 'work',
      tags: [],
    })
    setDraftTitle('')
  }

  const handleAddPreset = () => {
    if (!newPresetTitle.trim()) return
    const next: TimerPreset[] = [
      ...presets,
      {
        id: `preset-${generateId()}`,
        title: newPresetTitle.trim(),
        categoryId: newPresetCatId,
        tags: [],
        order: presets.length,
      },
    ]
    onSavePresets(next)
    setNewPresetTitle('')
  }

  const handleRemovePreset = (id: string) => {
    onSavePresets(presets.filter((p) => p.id !== id))
  }

  if (activeTimer) {
    const cat = categories.find((c) => c.id === activeTimer.categoryId)
    const elapsedMs = Math.max(0, nowTs - activeTimer.startedAt)

    return (
      <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 sm:px-4 py-2.5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 flex-1 min-w-[210px]">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
            </span>

            <select
              value={activeTimer.categoryId}
              onChange={(e) => onUpdateActiveTimer({ categoryId: e.target.value })}
              className="px-2 py-1 rounded-md text-xs font-medium bg-[var(--bg-elevated)] border border-[var(--border-subtle)] cursor-pointer"
              style={{ color: cat?.color }}
              aria-label="切换计时分类"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={activeTimer.title}
              onChange={(e) => onUpdateActiveTimer({ title: e.target.value })}
              placeholder="输入当前正在做的事..."
              className="flex-1 min-w-[120px] px-2.5 py-1 rounded-md text-sm bg-[var(--bg-elevated)] border border-[var(--border-subtle)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <span className="font-mono text-base sm:text-lg font-semibold tabular-nums px-2">
              {formatElapsedClock(elapsedMs)}
            </span>

            <button
              type="button"
              onClick={onStopTimer}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>停止并记录</span>
            </button>

            <button
              type="button"
              onClick={onDiscardTimer}
              title="放弃此次计时"
              className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-red-500 cursor-pointer"
              aria-label="放弃计时"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 sm:px-4 py-2">
      <div className="max-w-7xl mx-auto space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handleStart} className="flex items-center gap-2 flex-1 min-w-[240px]">
            <select
              value={draftCategoryId}
              onChange={(e) => setDraftCategoryId(e.target.value)}
              className="px-2 py-1.5 rounded-lg text-xs font-medium bg-[var(--bg-elevated)] border border-[var(--border-subtle)] cursor-pointer"
              aria-label="选择计时分类"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder="准备开始做什么？（可留空直接计时）"
              className="flex-1 min-w-[140px] px-3 py-1.5 rounded-lg text-sm bg-[var(--bg-elevated)] border border-[var(--border-subtle)] focus:outline-none focus:border-[var(--accent-primary)]"
            />

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium bg-[var(--accent-primary)] text-white hover:opacity-95 shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>开始计时</span>
            </button>
          </form>

          {/* 快捷预设模板区 */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {presets.map((p) => {
              const cat = categories.find((c) => c.id === p.categoryId)
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    onStartTimer({
                      title: p.title,
                      categoryId: p.categoryId,
                      tags: p.tags,
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--accent-primary)] transition cursor-pointer"
                  title={`一键开始：${p.title}`}
                >
                  <span style={{ color: cat?.color ?? '#3b82f6' }}>
                    <CategoryIcon name={cat?.icon ?? 'Tag'} className="w-3 h-3" />
                  </span>
                  <span>{p.title}</span>
                </button>
              )
            })}

            <button
              type="button"
              onClick={() => setManagingPresets(!managingPresets)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-dashed border-[var(--border-subtle)] cursor-pointer"
              title="管理快捷计时模板"
            >
              <Bookmark className="w-3 h-3" />
              <span>{managingPresets ? '收起' : '模板'}</span>
            </button>
          </div>
        </div>

        {/* 预设模板管理抽屉 */}
        {managingPresets && (
          <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2 text-xs">
            {presets.map((p) => (
              <span
                key={p.id}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)]"
              >
                <span>{p.title}</span>
                <button
                  type="button"
                  onClick={() => handleRemovePreset(p.id)}
                  className="text-[var(--text-muted)] hover:text-red-500 cursor-pointer"
                  aria-label={`删除模板 ${p.title}`}
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </span>
            ))}

            <div className="flex items-center gap-1.5 ml-auto">
              <select
                value={newPresetCatId}
                onChange={(e) => setNewPresetCatId(e.target.value)}
                className="px-2 py-1 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)]"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={newPresetTitle}
                onChange={(e) => setNewPresetTitle(e.target.value)}
                placeholder="新模板名称"
                className="w-28 px-2 py-1 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)]"
              />
              <button
                type="button"
                onClick={handleAddPreset}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--accent-primary)] text-white cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>添加</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
