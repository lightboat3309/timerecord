import { useEffect, useMemo, useState } from 'react'
import { X, Trash2, AlertTriangle, Plus } from 'lucide-react'
import type { Category, TimeEntry } from '../types/time'
import { findOverlappingEntries, formatDuration, MINUTE_MS, toDateKey } from '../core/timeEngine'
import { CategoryIcon } from './CategoryIcon'

export interface EntryDraft {
  id?: string
  title: string
  categoryId: string
  tags: string[]
  note: string
  startTime: number
  endTime: number
  source: 'timeline' | 'timer'
}

interface EntryEditorModalProps {
  open: boolean
  draft: EntryDraft | null
  categories: Category[]
  existingEntries: TimeEntry[]
  recentTags: string[]
  onClose: () => void
  onSave: (draft: EntryDraft) => void
  onDelete?: (id: string) => void
}

function toDatetimeLocalValue(ts: number): string {
  const d = new Date(ts)
  const datePart = toDateKey(ts)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${datePart}T${hh}:${mm}`
}

function parseDatetimeLocalValue(val: string): number {
  const ts = new Date(val).getTime()
  return Number.isNaN(ts) ? Date.now() : ts
}

/**
 * 时间块新建 / 编辑弹窗（桌面端居中对话框，移动端自适应 Bottom Sheet）
 */
export function EntryEditorModal({
  open,
  draft,
  categories,
  existingEntries,
  recentTags,
  onClose,
  onSave,
  onDelete,
}: EntryEditorModalProps) {
  const [title, setTitle] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [tagInput, setTagInput] = useState('')
  const [note, setNote] = useState('')
  const [startStr, setStartStr] = useState('')
  const [endStr, setEndStr] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (!open || !draft) return
    setTitle(draft.title)
    setCategoryId(draft.categoryId || categories[0]?.id || 'work')
    setTags(draft.tags)
    setTagInput('')
    setNote(draft.note)
    setStartStr(toDatetimeLocalValue(draft.startTime))
    setEndStr(toDatetimeLocalValue(draft.endTime))
    setConfirmDelete(false)
  }, [open, draft, categories])

  const startTs = useMemo(() => parseDatetimeLocalValue(startStr), [startStr])
  const endTs = useMemo(() => parseDatetimeLocalValue(endStr), [endStr])

  const durationValid = endTs - startTs >= MINUTE_MS
  const overlappingEntries = useMemo(() => {
    if (!durationValid) return []
    return findOverlappingEntries(startTs, endTs, existingEntries, draft?.id)
  }, [durationValid, startTs, endTs, existingEntries, draft?.id])

  if (!open || !draft) return null

  const addTag = (raw: string) => {
    const clean = raw.trim().replace(/^#/, '')
    if (!clean) return
    if (!tags.includes(clean)) {
      setTags([...tags, clean])
    }
    setTagInput('')
  }

  const removeTag = (target: string) => {
    setTags(tags.filter((t) => t !== target))
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!durationValid || overlappingEntries.length > 0) return
    const selectedCat = categories.find((c) => c.id === categoryId)
    onSave({
      ...draft,
      title: title.trim() || selectedCat?.name || '未命名事件',
      categoryId,
      tags,
      note: note.trim(),
      startTime: startTs,
      endTime: endTs,
    })
  }

  const handleSnapAvoid = () => {
    if (overlappingEntries.length === 0) return
    // 自动把时间块贴近第一个不重叠边界（优先尝试推到重叠块后或前）
    const first = overlappingEntries[0]
    const last = overlappingEntries[overlappingEntries.length - 1]
    const duration = endTs - startTs
    if (startTs < first.startTime && first.startTime - startTs >= MINUTE_MS) {
      setEndStr(toDatetimeLocalValue(first.startTime))
    } else {
      setStartStr(toDatetimeLocalValue(last.endTime))
      setEndStr(toDatetimeLocalValue(last.endTime + duration))
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-2xl p-4 sm:p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 移动端顶部抽屉把手 */}
        <div className="sm:hidden flex justify-center -mt-1 pb-1">
          <div className="w-10 h-1 rounded-full bg-[var(--border-subtle)]" />
        </div>

        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">
            {draft.id ? '编辑时间记录' : '新建时间记录'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] cursor-pointer"
            aria-label="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 标题 */}
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              事件名称
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：编写核心模块、阅读、午休..."
              className="w-full px-3 py-2 rounded-lg text-sm bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:outline-none focus:border-[var(--accent-primary)]"
              autoFocus
            />
          </div>

          {/* 分类选择 */}
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              所属分类
            </label>
            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => {
                const active = cat.id === categoryId
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryId(cat.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                      active
                        ? 'ring-2 ring-offset-1 ring-[var(--accent-primary)] border-transparent'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] opacity-80 hover:opacity-100'
                    }`}
                    style={
                      active
                        ? { backgroundColor: `${cat.color}22`, color: cat.color }
                        : undefined
                    }
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: cat.color }}
                    />
                    <CategoryIcon name={cat.icon} className="w-3.5 h-3.5" />
                    <span>{cat.name}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* 精确到分钟的起止时间 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                开始时间（支持跨天与精确分钟）
              </label>
              <input
                type="datetime-local"
                value={startStr}
                onChange={(e) => setStartStr(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                结束时间（时长：{durationValid ? formatDuration(endTs - startTs) : '无效'}）
              </label>
              <input
                type="datetime-local"
                value={endStr}
                onChange={(e) => setEndStr(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
            </div>
          </div>

          {/* 严格互斥冲突或时长校验提示 */}
          {!durationValid && (
            <div className="flex items-center gap-2 text-xs text-red-500 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>结束时间必须晚于开始时间至少 1 分钟。</span>
            </div>
          )}

          {overlappingEntries.length > 0 && (
            <div className="flex items-start justify-between gap-2 text-xs text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  与已有记录「{overlappingEntries[0].title}」等 {overlappingEntries.length} 条记录时间重叠（系统要求严格互斥）。
                </span>
              </div>
              <button
                type="button"
                onClick={handleSnapAvoid}
                className="shrink-0 underline font-medium cursor-pointer"
              >
                自动贴边
              </button>
            </div>
          )}

          {/* 标签输入 */}
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              标签（可选）
            </label>
            <div className="flex flex-wrap items-center gap-1.5 mb-2">
              {tags.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-[var(--bg-surface)] border border-[var(--border-subtle)]"
                >
                  #{t}
                  <button
                    type="button"
                    onClick={() => removeTag(t)}
                    className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault()
                    addTag(tagInput)
                  }
                }}
                placeholder="输入标签后按回车添加"
                className="flex-1 px-3 py-1.5 rounded-lg text-sm bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
              <button
                type="button"
                onClick={() => addTag(tagInput)}
                className="px-2.5 py-1.5 rounded-lg text-xs border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:opacity-90 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
            {recentTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {recentTags
                  .filter((rt) => !tags.includes(rt))
                  .slice(0, 6)
                  .map((rt) => (
                    <button
                      key={rt}
                      type="button"
                      onClick={() => addTag(rt)}
                      className="text-[11px] px-2 py-0.5 rounded-full border border-dashed border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      + #{rt}
                    </button>
                  ))}
              </div>
            )}
          </div>

          {/* 备注 */}
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              备注（可选）
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="补充细节、产出或感受..."
              className="w-full px-3 py-2 rounded-lg text-sm bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:outline-none focus:border-[var(--accent-primary)] resize-none"
            />
          </div>

          {/* 底部操作按钮 */}
          <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]">
            {draft.id && onDelete ? (
              confirmDelete ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onDelete(draft.id!)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-red-500 text-white hover:bg-red-600 cursor-pointer"
                  >
                    确认删除
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-2 py-1.5 rounded-lg text-xs text-[var(--text-secondary)] cursor-pointer"
                  >
                    取消
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-red-500 hover:bg-red-500/10 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>删除</span>
                </button>
              )
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-lg text-sm border border-[var(--border-subtle)] hover:bg-[var(--bg-surface)] cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={!durationValid || overlappingEntries.length > 0}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-[var(--accent-primary)] text-white disabled:opacity-40 hover:opacity-95 cursor-pointer"
              >
                保存
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
