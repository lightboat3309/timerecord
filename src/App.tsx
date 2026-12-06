import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BarChart3,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  PieChart,
  Plus,
  Settings,
  Sun,
  Moon,
} from 'lucide-react'
import type {
  ActiveTimerState,
  Category,
  DailyNote,
  ThemeMode,
  TimeEntry,
  TimerPreset,
  TimelineViewMode,
} from './types/time'
import { generateId } from './core/id'
import {
  MINUTE_MS,
  addDaysToDateKey,
  findOverlappingEntries,
  getDayStartTs,
  HOUR_MS,
  resolveTimerConflict,
  toDateKey,
} from './core/timeEngine'
import {
  batchMutateEntries,
  deleteEntryById,
  loadInitialData,
  putDailyNote,
  putEntry,
  replaceAllData,
  saveActiveTimer,
  saveCategories,
  saveThemeMode,
  saveTimerPresets,
} from './storage/db'
import type { BackupPayload } from './storage/exportImport'
import { TimerBar } from './components/TimerBar'
import { TimelineGrid } from './components/TimelineGrid'
import { DaySummarySidebar } from './components/DaySummarySidebar'
import { EntryEditorModal, type EntryDraft } from './components/EntryEditorModal'
import { TimerConflictModal } from './components/TimerConflictModal'
import { StatsView } from './components/StatsView'
import { SettingsModal } from './components/SettingsModal'

type AppTab = 'timeline' | 'summary' | 'stats'

interface PendingTimerSave {
  title: string
  categoryId: string
  tags: string[]
  startTime: number
  endTime: number
  overlaps: TimeEntry[]
}

/**
 * TimeLog 主应用容器
 */
export function App() {
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<AppTab>('timeline')
  const [viewMode, setViewMode] = useState<TimelineViewMode>('day')
  const [selectedDateKey, setSelectedDateKey] = useState(() => toDateKey(Date.now()))
  const [themeMode, setThemeMode] = useState<ThemeMode>('system')

  const [categories, setCategories] = useState<Category[]>([])
  const [entries, setEntries] = useState<TimeEntry[]>([])
  const [dailyNotes, setDailyNotes] = useState<DailyNote[]>([])
  const [timerPresets, setTimerPresets] = useState<TimerPreset[]>([])
  const [activeTimer, setActiveTimer] = useState<ActiveTimerState | null>(null)

  const [editorDraft, setEditorDraft] = useState<EntryDraft | null>(null)
  const [pendingTimerConflict, setPendingTimerConflict] = useState<PendingTimerSave | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [toastMsg, setToastMsg] = useState<string | null>(null)

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg)
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev))
    }, 2400)
  }, [])

  // 初始化加载 IndexedDB 数据
  useEffect(() => {
    let mounted = true
    loadInitialData()
      .then((data) => {
        if (!mounted) return
        setCategories(data.categories)
        setEntries(data.entries)
        setDailyNotes(data.dailyNotes)
        setTimerPresets(data.timerPresets)
        setActiveTimer(data.activeTimer)
        setThemeMode(data.themeMode)
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [])

  // 应用亮/暗色主题并响应系统主题变化
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const applyTheme = () => {
      const isDark = themeMode === 'dark' || (themeMode === 'system' && media.matches)
      document.documentElement.classList.toggle('dark', isDark)
    }
    applyTheme()
    media.addEventListener('change', applyTheme)
    return () => media.removeEventListener('change', applyTheme)
  }, [themeMode])

  // 最近使用过的标签（供编辑器快捷点选）
  const recentTags = useMemo(() => {
    const counts = new Map<string, number>()
    for (const e of entries) {
      for (const t of e.tags) {
        counts.set(t, (counts.get(t) ?? 0) + 1)
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([tag]) => tag)
  }, [entries])

  const selectedDailyNote = useMemo(
    () => dailyNotes.find((n) => n.dateKey === selectedDateKey),
    [dailyNotes, selectedDateKey],
  )

  const handleChangeTheme = (mode: ThemeMode) => {
    setThemeMode(mode)
    void saveThemeMode(mode)
  }

  const handleQuickToggleTheme = () => {
    const isCurrentlyDark = document.documentElement.classList.contains('dark')
    handleChangeTheme(isCurrentlyDark ? 'light' : 'dark')
  }

  // 全局 Esc 关闭弹窗
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEditorDraft(null)
        setSettingsOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // ----------------- 时间块 CRUD -----------------
  const handleSaveEntryDraft = async (draft: EntryDraft) => {
    const now = Date.now()
    if (draft.id) {
      const existing = entries.find((e) => e.id === draft.id)
      const updated: TimeEntry = {
        id: draft.id,
        title: draft.title,
        categoryId: draft.categoryId,
        tags: draft.tags,
        note: draft.note,
        startTime: draft.startTime,
        endTime: draft.endTime,
        source: existing?.source ?? draft.source,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      }
      await putEntry(updated)
      setEntries((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)).sort((a, b) => a.startTime - b.startTime),
      )
    } else {
      const created: TimeEntry = {
        id: generateId(),
        title: draft.title,
        categoryId: draft.categoryId,
        tags: draft.tags,
        note: draft.note,
        startTime: draft.startTime,
        endTime: draft.endTime,
        source: draft.source,
        createdAt: now,
        updatedAt: now,
      }
      await putEntry(created)
      setEntries((prev) => [...prev, created].sort((a, b) => a.startTime - b.startTime))
    }
    setEditorDraft(null)
  }

  const handleDeleteEntry = async (id: string) => {
    await deleteEntryById(id)
    setEntries((prev) => prev.filter((e) => e.id !== id))
    setEditorDraft(null)
  }

  const handleCommitMoveOrResize = async (entryId: string, startTime: number, endTime: number) => {
    const target = entries.find((e) => e.id === entryId)
    if (!target) return
    const updated: TimeEntry = {
      ...target,
      startTime,
      endTime,
      updatedAt: Date.now(),
    }
    await putEntry(updated)
    setEntries((prev) =>
      prev.map((item) => (item.id === entryId ? updated : item)).sort((a, b) => a.startTime - b.startTime),
    )
  }

  // ----------------- 辅助计时器 -----------------
  const handleStartTimer = async (payload: { title: string; categoryId: string; tags: string[] }) => {
    const next: ActiveTimerState = {
      id: crypto.randomUUID(),
      title: payload.title,
      categoryId: payload.categoryId,
      tags: payload.tags,
      startedAt: Date.now(),
    }
    setActiveTimer(next)
    await saveActiveTimer(next)
  }

  const handleUpdateActiveTimer = async (patch: Partial<ActiveTimerState>) => {
    if (!activeTimer) return
    const updated = { ...activeTimer, ...patch }
    setActiveTimer(updated)
    await saveActiveTimer(updated)
  }

  const handleDiscardTimer = async () => {
    setActiveTimer(null)
    await saveActiveTimer(null)
  }

  const handleStopTimer = async () => {
    if (!activeTimer) return
    const now = Date.now()
    const effectiveEnd = Math.max(now, activeTimer.startedAt + MINUTE_MS)
    const overlaps = findOverlappingEntries(activeTimer.startedAt, effectiveEnd, entries)

    if (overlaps.length === 0) {
      const cat = categories.find((c) => c.id === activeTimer.categoryId)
      const created: TimeEntry = {
        id: generateId(),
        title: activeTimer.title.trim() || cat?.name || '专注事项',
        categoryId: activeTimer.categoryId,
        tags: activeTimer.tags,
        note: '',
        startTime: activeTimer.startedAt,
        endTime: effectiveEnd,
        source: 'timer',
        createdAt: now,
        updatedAt: now,
      }
      await putEntry(created)
      await saveActiveTimer(null)
      setEntries((prev) => [...prev, created].sort((a, b) => a.startTime - b.startTime))
      setActiveTimer(null)
      setSelectedDateKey(toDateKey(effectiveEnd))
      showToast(`已记录「${created.title}」`)
      return
    }

    // 存在冲突 -> 弹出微调确认窗口
    setPendingTimerConflict({
      title: activeTimer.title.trim() || '专注事项',
      categoryId: activeTimer.categoryId,
      tags: activeTimer.tags,
      startTime: activeTimer.startedAt,
      endTime: effectiveEnd,
      overlaps,
    })
  }

  const applyTimerConflictMode = async (mode: 'avoid' | 'overwrite') => {
    if (!pendingTimerConflict) return
    const plan = resolveTimerConflict(
      pendingTimerConflict.startTime,
      pendingTimerConflict.endTime,
      entries,
      mode,
    )
    const now = Date.now()

    const newEntries: TimeEntry[] = [
      ...plan.createRanges.map((r) => ({
        id: generateId(),
        title: pendingTimerConflict.title,
        categoryId: pendingTimerConflict.categoryId,
        tags: pendingTimerConflict.tags,
        note: '',
        startTime: r.startTime,
        endTime: r.endTime,
        source: 'timer' as const,
        createdAt: now,
        updatedAt: now,
      })),
      ...plan.splitEntries.map((s) => ({
        ...s,
        id: generateId(),
        createdAt: now,
        updatedAt: now,
      })),
    ]

    const upsert = [...plan.updateEntries, ...newEntries]
    await batchMutateEntries({ upsert, deleteIds: plan.deleteIds })
    await saveActiveTimer(null)

    const deleteSet = new Set(plan.deleteIds)
    const updateMap = new Map(plan.updateEntries.map((u) => [u.id, u]))
    setEntries((prev) =>
      [
        ...prev
          .filter((item) => !deleteSet.has(item.id))
          .map((item) => updateMap.get(item.id) ?? item),
        ...newEntries,
      ].sort((a, b) => a.startTime - b.startTime),
    )

    setActiveTimer(null)
    setPendingTimerConflict(null)
    setSelectedDateKey(toDateKey(pendingTimerConflict.endTime))
    showToast(mode === 'avoid' ? '已自动避让并填充空隙' : '已覆盖冲突时段并保存记录')
  }

  const handleManualAdjustConflict = () => {
    if (!pendingTimerConflict) return
    setEditorDraft({
      title: pendingTimerConflict.title,
      categoryId: pendingTimerConflict.categoryId,
      tags: pendingTimerConflict.tags,
      note: '',
      startTime: pendingTimerConflict.startTime,
      endTime: pendingTimerConflict.endTime,
      source: 'timer',
    })
    setPendingTimerConflict(null)
    setActiveTimer(null)
    void saveActiveTimer(null)
  }

  const handleDiscardConflict = async () => {
    setPendingTimerConflict(null)
    setActiveTimer(null)
    await saveActiveTimer(null)
  }

  // ----------------- 每日小结 / 分类 / 模板 / 备份 -----------------
  const handleSaveDailyNote = async (dateKey: string, content: string) => {
    const note: DailyNote = { dateKey, content, updatedAt: Date.now() }
    await putDailyNote(note)
    setDailyNotes((prev) => {
      const rest = prev.filter((n) => n.dateKey !== dateKey)
      return [...rest, note]
    })
  }

  const handleSaveCategories = async (next: Category[]) => {
    setCategories(next)
    await saveCategories(next)
  }

  const handleSavePresets = async (next: TimerPreset[]) => {
    setTimerPresets(next)
    await saveTimerPresets(next)
  }

  const handleRestoreBackup = async (payload: BackupPayload) => {
    await replaceAllData(payload)
    setCategories(payload.categories.sort((a, b) => a.order - b.order))
    setEntries(payload.entries.sort((a, b) => a.startTime - b.startTime))
    setDailyNotes(payload.dailyNotes)
    setTimerPresets(payload.timerPresets.sort((a, b) => a.order - b.order))
  }

  const handleStepDate = (dir: -1 | 1) => {
    const step = viewMode === 'week' ? 7 * dir : dir
    setSelectedDateKey((prev) => addDaysToDateKey(prev, step))
  }

  const openQuickNewModal = () => {
    const now = Date.now()
    const isToday = selectedDateKey === toDateKey(now)
    const dayStart = getDayStartTs(selectedDateKey)
    const defaultStart = isToday
      ? Math.max(dayStart, now - HOUR_MS)
      : dayStart + 9 * HOUR_MS
    const defaultEnd = defaultStart + HOUR_MS

    setEditorDraft({
      title: '',
      categoryId: categories[0]?.id ?? 'work',
      tags: [],
      note: '',
      startTime: defaultStart,
      endTime: defaultEnd,
      source: 'timeline',
    })
  }

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-secondary)] text-sm">
        正在加载本地时间记录...
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-hidden">
      {/* 顶部全局导航栏 */}
      <header className="h-14 shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 sm:px-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 font-semibold tracking-tight">
            <Clock className="w-5 h-5 text-[var(--accent-primary)]" />
            <span>TimeLog</span>
          </div>

          {/* 桌面端主视图切换 */}
          <nav className="hidden md:flex items-center rounded-lg p-0.5 bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => setActiveTab('timeline')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                activeTab !== 'stats'
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>时间轴</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('stats')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                activeTab === 'stats'
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>统计复盘</span>
            </button>
          </nav>
        </div>

        {/* 日期切换与日/周视图开关（仅在时间轴/当日汇总下展示） */}
        {activeTab !== 'stats' && (
          <div className="flex items-center gap-1.5 sm:gap-2">
            <div className="hidden sm:inline-flex rounded-lg p-0.5 bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setViewMode('day')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                  viewMode === 'day'
                    ? 'bg-[var(--bg-elevated)] shadow-xs text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                日
              </button>
              <button
                type="button"
                onClick={() => setViewMode('week')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                  viewMode === 'week'
                    ? 'bg-[var(--bg-elevated)] shadow-xs text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                周
              </button>
            </div>

            <div className="flex items-center">
              <button
                type="button"
                onClick={() => handleStepDate(-1)}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                aria-label="上一天或上一周"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <input
                type="date"
                value={selectedDateKey}
                onChange={(e) => {
                  if (e.target.value) setSelectedDateKey(e.target.value)
                }}
                className="px-1.5 py-1 rounded-md text-xs font-mono bg-transparent border border-transparent hover:border-[var(--border-subtle)] focus:outline-none focus:border-[var(--accent-primary)] cursor-pointer"
              />
              <button
                type="button"
                onClick={() => handleStepDate(1)}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                aria-label="下一天或下一周"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSelectedDateKey(toDateKey(Date.now()))}
              className="hidden sm:inline-flex px-2.5 py-1 rounded-lg text-xs border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--accent-primary)] cursor-pointer"
            >
              今天
            </button>
          </div>
        )}

        {/* 右侧工具按钮 */}
        <div className="flex items-center gap-1.5">
          {/* 移动端快捷切换日/周 */}
          {activeTab === 'timeline' && (
            <button
              type="button"
              onClick={() => setViewMode(viewMode === 'day' ? 'week' : 'day')}
              className="sm:hidden px-2 py-1 rounded-lg text-xs border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
            >
              {viewMode === 'day' ? '日' : '周'}
            </button>
          )}

          <button
            type="button"
            onClick={openQuickNewModal}
            className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--accent-primary)] cursor-pointer"
            title="新建时间记录"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>补录</span>
          </button>

          <button
            type="button"
            onClick={handleQuickToggleTheme}
            className="p-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--accent-primary)] cursor-pointer"
            aria-label="切换明暗主题"
            title="切换明暗主题"
          >
            {themeMode === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="p-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--accent-primary)] cursor-pointer"
            aria-label="设置与数据备份"
            title="设置、分类与备份"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* 顶部辅助计时器栏 */}
      <TimerBar
        activeTimer={activeTimer}
        categories={categories}
        presets={timerPresets}
        onStartTimer={handleStartTimer}
        onUpdateActiveTimer={handleUpdateActiveTimer}
        onStopTimer={handleStopTimer}
        onDiscardTimer={handleDiscardTimer}
        onSavePresets={handleSavePresets}
      />

      {/* 主工作区 */}
      <main className="flex-1 flex min-h-0 overflow-hidden relative">
        {activeTab === 'stats' ? (
          <StatsView
            entries={entries}
            categories={categories}
            anchorDateKey={selectedDateKey}
            onChangeAnchorDateKey={setSelectedDateKey}
          />
        ) : activeTab === 'summary' ? (
          <div className="flex-1 min-h-0 overflow-y-auto md:hidden">
            <DaySummarySidebar
              dateKey={selectedDateKey}
              entries={entries}
              categories={categories}
              dailyNote={selectedDailyNote}
              onSaveDailyNote={handleSaveDailyNote}
            />
          </div>
        ) : (
          <>
            <TimelineGrid
              viewMode={viewMode}
              selectedDateKey={selectedDateKey}
              entries={entries}
              categories={categories}
              onSelectDateKey={setSelectedDateKey}
              onRequestCreate={(startTime, endTime) =>
                setEditorDraft({
                  title: '',
                  categoryId: categories[0]?.id ?? 'work',
                  tags: [],
                  note: '',
                  startTime,
                  endTime,
                  source: 'timeline',
                })
              }
              onRequestEdit={(entry) =>
                setEditorDraft({
                  id: entry.id,
                  title: entry.title,
                  categoryId: entry.categoryId,
                  tags: entry.tags,
                  note: entry.note,
                  startTime: entry.startTime,
                  endTime: entry.endTime,
                  source: entry.source,
                })
              }
              onCommitMoveOrResize={handleCommitMoveOrResize}
            />

            {/* 桌面端常驻右侧当日汇总与小结侧栏 */}
            <aside className="hidden md:block w-80 shrink-0 border-l border-[var(--border-subtle)] min-h-0">
              <DaySummarySidebar
                dateKey={selectedDateKey}
                entries={entries}
                categories={categories}
                dailyNote={selectedDailyNote}
                onSaveDailyNote={handleSaveDailyNote}
              />
            </aside>
          </>
        )}

        {/* 移动端右下角快速补录悬浮按钮 */}
        {activeTab === 'timeline' && (
          <button
            type="button"
            onClick={openQuickNewModal}
            className="sm:hidden fixed right-4 bottom-18 z-30 w-12 h-12 rounded-full bg-[var(--accent-primary)] text-white shadow-lg flex items-center justify-center active:scale-95 transition"
            aria-label="快速补录"
          >
            <Plus className="w-6 h-6" />
          </button>
        )}
      </main>

      {/* 移动端底部 Tab 栏 */}
      <nav className="md:hidden h-14 shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] grid grid-cols-3">
        <button
          type="button"
          onClick={() => setActiveTab('timeline')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] ${
            activeTab === 'timeline'
              ? 'text-[var(--accent-primary)] font-medium'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          <CalendarDays className="w-4 h-4" />
          <span>时间轴</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('summary')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] ${
            activeTab === 'summary'
              ? 'text-[var(--accent-primary)] font-medium'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          <PieChart className="w-4 h-4" />
          <span>当日小结</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('stats')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] ${
            activeTab === 'stats'
              ? 'text-[var(--accent-primary)] font-medium'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>统计复盘</span>
        </button>
      </nav>

      {/* 轻提示 Toast */}
      {toastMsg && (
        <div className="fixed bottom-18 sm:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full text-xs font-medium bg-[var(--text-primary)] text-[var(--bg-canvas)] shadow-lg">
          {toastMsg}
        </div>
      )}

      {/* 时间块新建/编辑弹窗 */}
      <EntryEditorModal
        open={Boolean(editorDraft)}
        draft={editorDraft}
        categories={categories}
        existingEntries={entries}
        recentTags={recentTags}
        onClose={() => setEditorDraft(null)}
        onSave={handleSaveEntryDraft}
        onDelete={handleDeleteEntry}
      />

      {/* 计时结束碰撞微调确认窗 */}
      <TimerConflictModal
        open={Boolean(pendingTimerConflict)}
        pending={pendingTimerConflict}
        overlappingEntries={pendingTimerConflict?.overlaps ?? []}
        onAvoidFill={() => void applyTimerConflictMode('avoid')}
        onOverwrite={() => void applyTimerConflictMode('overwrite')}
        onManualAdjust={handleManualAdjustConflict}
        onDiscard={() => void handleDiscardConflict()}
      />

      {/* 设置、分类管理与备份恢复 */}
      <SettingsModal
        open={settingsOpen}
        themeMode={themeMode}
        categories={categories}
        entries={entries}
        dailyNotes={dailyNotes}
        timerPresets={timerPresets}
        onClose={() => setSettingsOpen(false)}
        onChangeThemeMode={handleChangeTheme}
        onSaveCategories={handleSaveCategories}
        onRestoreBackup={handleRestoreBackup}
      />
    </div>
  )
}

export default App
