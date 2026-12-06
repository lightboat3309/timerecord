import { useRef, useState } from 'react'
import { X, Download, Upload, FileSpreadsheet, Plus, Trash2, Sun, Moon, Monitor } from 'lucide-react'
import type { Category, DailyNote, ThemeMode, TimeEntry, TimerPreset } from '../types/time'
import { CATEGORY_COLOR_PALETTE, CATEGORY_ICON_OPTIONS } from '../storage/defaults'
import {
  buildBackupJson,
  buildEntriesCsv,
  downloadTextFile,
  parseBackupJson,
  type BackupPayload,
} from '../storage/exportImport'
import { toDateKey } from '../core/timeEngine'
import { generateId } from '../core/id'
import { CategoryIcon } from './CategoryIcon'

interface SettingsModalProps {
  open: boolean
  themeMode: ThemeMode
  categories: Category[]
  entries: TimeEntry[]
  dailyNotes: DailyNote[]
  timerPresets: TimerPreset[]
  onClose: () => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onSaveCategories: (categories: Category[]) => void
  onRestoreBackup: (payload: BackupPayload) => Promise<void>
}

/**
 * 系统设置弹窗（主题切换、一级分类管理、JSON 全量备份恢复与 CSV 明细导出）
 */
export function SettingsModal({
  open,
  themeMode,
  categories,
  entries,
  dailyNotes,
  timerPresets,
  onClose,
  onChangeThemeMode,
  onSaveCategories,
  onRestoreBackup,
}: SettingsModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [newCatName, setNewCatName] = useState('')
  const [newCatColor, setNewCatColor] = useState(CATEGORY_COLOR_PALETTE[0])
  const [newCatIcon, setNewCatIcon] = useState(CATEGORY_ICON_OPTIONS[0])
  const [importMessage, setImportMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  if (!open) return null

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault()
    const clean = newCatName.trim()
    if (!clean) return
    const next: Category[] = [
      ...categories,
      {
        id: `cat-${generateId()}`,
        name: clean,
        color: newCatColor,
        icon: newCatIcon,
        order: categories.length,
      },
    ]
    onSaveCategories(next)
    setNewCatName('')
  }

  const handleDeleteCategory = (id: string) => {
    if (categories.length <= 1) return
    const inUse = entries.some((e) => e.categoryId === id)
    if (inUse) {
      setImportMessage({
        type: 'err',
        text: '该分类下已有时间记录，请先修改对应记录的分类后再删除。',
      })
      return
    }
    onSaveCategories(categories.filter((c) => c.id !== id))
  }

  const handleExportJson = () => {
    const json = buildBackupJson({ categories, entries, dailyNotes, timerPresets })
    downloadTextFile(`timelog-backup-${toDateKey(Date.now())}.json`, json, 'application/json')
  }

  const handleExportCsv = () => {
    const csv = buildEntriesCsv(entries, categories)
    downloadTextFile(`timelog-entries-${toDateKey(Date.now())}.csv`, csv, 'text/csv;charset=utf-8')
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const text = await file.text()
      const payload = parseBackupJson(text)
      await onRestoreBackup(payload)
      setImportMessage({
        type: 'ok',
        text: `成功恢复 ${payload.entries.length} 条时间记录与 ${payload.categories.length} 个分类！`,
      })
    } catch (err) {
      setImportMessage({
        type: 'err',
        text: err instanceof Error ? err.message : '导入失败',
      })
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-2xl p-5 sm:p-6 space-y-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">设置与数据管理</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 外观主题 */}
        <section className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            外观主题
          </h3>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'light', label: '亮色', icon: Sun },
                { id: 'dark', label: '暗色', icon: Moon },
                { id: 'system', label: '跟随系统', icon: Monitor },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon
              const active = themeMode === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeThemeMode(opt.id)}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-medium border transition cursor-pointer ${
                    active
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{opt.label}</span>
                </button>
              )
            })}
          </div>
        </section>

        {/* 一级主分类管理 */}
        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            分类管理
          </h3>

          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
              >
                <span style={{ color: cat.color }}>
                  <CategoryIcon name={cat.icon} className="w-3.5 h-3.5" />
                </span>
                <span>{cat.name}</span>
                {categories.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleDeleteCategory(cat.id)}
                    className="ml-1 text-[var(--text-muted)] hover:text-red-500 cursor-pointer"
                    title="删除分类"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <form
            onSubmit={handleAddCategory}
            className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-2.5"
          >
            <div className="flex gap-2">
              <input
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="新增分类名称（如：副业、社交）"
                className="flex-1 px-3 py-1.5 rounded-lg text-xs bg-[var(--bg-elevated)] border border-[var(--border-subtle)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--accent-primary)] text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>添加</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {CATEGORY_COLOR_PALETTE.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setNewCatColor(color)}
                  className={`w-5 h-5 rounded-full cursor-pointer transition ${
                    newCatColor === color ? 'ring-2 ring-offset-2 ring-[var(--accent-primary)]' : ''
                  }`}
                  style={{ backgroundColor: color }}
                  aria-label={`选择颜色 ${color}`}
                />
              ))}
              <span className="mx-1 text-[var(--border-subtle)]">|</span>
              {CATEGORY_ICON_OPTIONS.map((icon) => (
                <button
                  key={icon}
                  type="button"
                  onClick={() => setNewCatIcon(icon)}
                  className={`p-1 rounded-md border cursor-pointer ${
                    newCatIcon === icon
                      ? 'border-[var(--accent-primary)] text-[var(--accent-primary)] bg-[var(--accent-primary)]/10'
                      : 'border-transparent text-[var(--text-secondary)]'
                  }`}
                >
                  <CategoryIcon name={icon} className="w-3.5 h-3.5" />
                </button>
              ))}
            </div>
          </form>
        </section>

        {/* 数据备份与导出 */}
        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            数据备份与导出（纯本地 IndexedDB）
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent-primary)] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>导出 JSON 备份</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent-primary)] cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>导入 JSON 恢复</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent-primary)] cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>导出 CSV 明细</span>
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileChange}
            className="hidden"
          />

          {importMessage && (
            <div
              className={`text-xs px-3 py-2 rounded-lg border ${
                importMessage.type === 'ok'
                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-600 dark:text-emerald-400'
                  : 'bg-red-500/10 border-red-500/25 text-red-500'
              }`}
            >
              {importMessage.text}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
