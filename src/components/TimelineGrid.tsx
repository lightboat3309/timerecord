import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownRight, ArrowUpLeft } from 'lucide-react'
import type { Category, TimeEntry, TimelineViewMode } from '../types/time'
import {
  MINUTE_MS,
  SNAP_MINUTES,
  SNAP_MS,
  computeCreateDragRange,
  computeMoveDragRange,
  computeResizeDragRange,
  formatDurationCompact,
  formatTimeHHMM,
  getDayEndTs,
  getDaySegments,
  getDayStartTs,
  getGapBoundsAround,
  getWeekDateKeys,
  snapTimestamp,
  toDateKey,
} from '../core/timeEngine'
import { CategoryIcon } from './CategoryIcon'

export const HOUR_HEIGHT = 56
const TOTAL_HEIGHT = 24 * HOUR_HEIGHT
const WEEKDAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

interface DragPreview {
  mode: 'create' | 'move' | 'resize-top' | 'resize-bottom'
  entryId?: string
  startTime: number
  endTime: number
  categoryId: string
  title: string
}

interface PendingInteraction {
  mode: 'create' | 'move' | 'resize-top' | 'resize-bottom'
  pointerType: string
  pointerId: number
  startClientX: number
  startClientY: number
  activated: boolean
  dateKey: string
  anchorTs: number
  entry?: TimeEntry
  grabOffsetMs: number
  longPressTimer: number | null
}

interface TimelineGridProps {
  viewMode: TimelineViewMode
  selectedDateKey: string
  entries: TimeEntry[]
  categories: Category[]
  onSelectDateKey: (dateKey: string) => void
  onRequestCreate: (startTime: number, endTime: number) => void
  onRequestEdit: (entry: TimeEntry) => void
  onCommitMoveOrResize: (entryId: string, startTime: number, endTime: number) => void
}

function getDateLabel(dateKey: string): { shortDate: string; weekday: string } {
  const [y, m, d] = dateKey.split('-').map(Number)
  const dt = new Date(y, m - 1, d, 12, 0, 0)
  return {
    shortDate: `${m}/${d}`,
    weekday: WEEKDAY_LABELS[dt.getDay()],
  }
}

/**
 * 24 小时可视化时间轴（支持日/周视图、桌面指针拖拽、移动端长按防滚动拖拽）
 */
export function TimelineGrid({
  viewMode,
  selectedDateKey,
  entries,
  categories,
  onSelectDateKey,
  onRequestCreate,
  onRequestEdit,
  onCommitMoveOrResize,
}: TimelineGridProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null)
  const columnRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const interactionRef = useRef<PendingInteraction | null>(null)
  const previewRef = useRef<DragPreview | null>(null)

  const [dragPreview, setDragPreview] = useState<DragPreview | null>(null)
  const [isTouchDragging, setIsTouchDragging] = useState(false)
  const [nowTs, setNowTs] = useState(() => Date.now())

  const todayKey = toDateKey(nowTs)
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])

  const dateKeys = useMemo(
    () => (viewMode === 'day' ? [selectedDateKey] : getWeekDateKeys(selectedDateKey, true)),
    [viewMode, selectedDateKey],
  )

  // 更新当前时间线
  useEffect(() => {
    const id = window.setInterval(() => setNowTs(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [])

  // 首次挂载时自动滚动到早上 08:00 附近，方便开屏视野
  useEffect(() => {
    const el = scrollContainerRef.current
    if (!el) return
    el.scrollTop = 7.5 * HOUR_HEIGHT
  }, [])

  // 移动端长按激活拖拽后，阻止页面随手指一起滚动
  useEffect(() => {
    if (!isTouchDragging) return
    const preventScroll = (ev: TouchEvent) => {
      if (ev.cancelable) ev.preventDefault()
    }
    window.addEventListener('touchmove', preventScroll, { passive: false })
    return () => {
      window.removeEventListener('touchmove', preventScroll)
    }
  }, [isTouchDragging])

  const updatePreview = (next: DragPreview | null) => {
    previewRef.current = next
    setDragPreview(next)
  }

  /** 根据屏幕坐标找到命中的日期列与时间戳 */
  const resolvePointerPosition = (
    clientX: number,
    clientY: number,
    fallbackDateKey: string,
  ): { dateKey: string; ts: number } => {
    let targetKey = fallbackDateKey
    for (const dk of dateKeys) {
      const col = columnRefs.current[dk]
      if (!col) continue
      const rect = col.getBoundingClientRect()
      if (clientX >= rect.left && clientX <= rect.right) {
        targetKey = dk
        break
      }
    }

    const targetCol = columnRefs.current[targetKey]
    const dayStart = getDayStartTs(targetKey)
    const dayEnd = getDayEndTs(targetKey)
    if (!targetCol) return { dateKey: targetKey, ts: dayStart }

    const rect = targetCol.getBoundingClientRect()
    const relY = Math.max(0, Math.min(TOTAL_HEIGHT, clientY - rect.top))
    const minutes = (relY / HOUR_HEIGHT) * 60
    const ts = Math.max(dayStart, Math.min(dayEnd, dayStart + minutes * MINUTE_MS))
    return { dateKey: targetKey, ts }
  }

  const computeAndSetPreview = (inter: PendingInteraction, clientX: number, clientY: number) => {
    const { dateKey: hitDateKey, ts: currentTs } = resolvePointerPosition(
      clientX,
      clientY,
      inter.dateKey,
    )

    if (inter.mode === 'create') {
      const dayStart = getDayStartTs(inter.dateKey)
      const dayEnd = getDayEndTs(inter.dateKey)
      const colTs = resolvePointerPosition(
        columnRefs.current[inter.dateKey]?.getBoundingClientRect().left ?? clientX,
        clientY,
        inter.dateKey,
      ).ts
      const range = computeCreateDragRange({
        anchorTs: inter.anchorTs,
        currentTs: colTs,
        entries,
        dayStart,
        dayEnd,
        stepMinutes: SNAP_MINUTES,
      })
      if (!range) {
        updatePreview(null)
        return
      }
      updatePreview({
        mode: 'create',
        startTime: range.startTime,
        endTime: range.endTime,
        categoryId: categories[0]?.id ?? 'work',
        title: '新建记录',
      })
      return
    }

    if (!inter.entry) return

    if (inter.mode === 'move') {
      // 周视图允许跨列移动，日视图限定在当天
      const moveDayKey = viewMode === 'week' ? hitDateKey : inter.dateKey
      const minBound = getDayStartTs(moveDayKey)
      const maxBound = getDayEndTs(moveDayKey)
      const proposedStart = currentTs - inter.grabOffsetMs
      const range = computeMoveDragRange({
        entry: inter.entry,
        proposedStart,
        entries,
        minBound,
        maxBound,
        stepMinutes: SNAP_MINUTES,
      })
      updatePreview({
        mode: 'move',
        entryId: inter.entry.id,
        startTime: range.startTime,
        endTime: range.endTime,
        categoryId: inter.entry.categoryId,
        title: inter.entry.title,
      })
      return
    }

    if (inter.mode === 'resize-top' || inter.mode === 'resize-bottom') {
      const minBound = getDayStartTs(inter.dateKey)
      const maxBound = getDayEndTs(inter.dateKey)
      const range = computeResizeDragRange({
        entry: inter.entry,
        edge: inter.mode === 'resize-top' ? 'top' : 'bottom',
        proposedTs: currentTs,
        entries,
        minBound,
        maxBound,
        stepMinutes: SNAP_MINUTES,
      })
      updatePreview({
        mode: inter.mode,
        entryId: inter.entry.id,
        startTime: range.startTime,
        endTime: range.endTime,
        categoryId: inter.entry.categoryId,
        title: inter.entry.title,
      })
    }
  }

  const cleanupInteraction = () => {
    const inter = interactionRef.current
    if (inter?.longPressTimer) {
      window.clearTimeout(inter.longPressTimer)
    }
    interactionRef.current = null
    setIsTouchDragging(false)
    updatePreview(null)
  }

  // 全局监听 pointermove / pointerup / pointercancel，保证拖动时滑出区块外不丢失状态
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const inter = interactionRef.current
      if (!inter || e.pointerId !== inter.pointerId) return

      const dx = e.clientX - inter.startClientX
      const dy = e.clientY - inter.startClientY
      const dist = Math.hypot(dx, dy)

      if (!inter.activated) {
        if (inter.pointerType === 'touch' || inter.pointerType === 'pen') {
          // 触控在长按激活前移动超过 8px，取消长按判定让浏览器自然滚动
          if (dist > 8) {
            cleanupInteraction()
          }
          return
        }

        // 鼠标移动超过 4px 立即激活拖拽
        if (dist > 4) {
          inter.activated = true
        } else {
          return
        }
      }

      computeAndSetPreview(inter, e.clientX, e.clientY)
    }

    const handlePointerUp = (e: PointerEvent) => {
      const inter = interactionRef.current
      if (!inter || e.pointerId !== inter.pointerId) return

      if (inter.longPressTimer) {
        window.clearTimeout(inter.longPressTimer)
        inter.longPressTimer = null
      }

      const finalPreview = previewRef.current
      const wasActivated = inter.activated

      // 清理状态前保留关键字段
      const mode = inter.mode
      const entry = inter.entry
      const anchorTs = inter.anchorTs
      const dateKey = inter.dateKey

      cleanupInteraction()

      if (wasActivated && finalPreview) {
        if (mode === 'create') {
          onRequestCreate(finalPreview.startTime, finalPreview.endTime)
        } else if (entry) {
          if (finalPreview.startTime !== entry.startTime || finalPreview.endTime !== entry.endTime) {
            onCommitMoveOrResize(entry.id, finalPreview.startTime, finalPreview.endTime)
          }
        }
        return
      }

      // 未激活拖拽 -> 当作点击事件处理
      if (!wasActivated) {
        if (mode === 'create') {
          const dayStart = getDayStartTs(dateKey)
          const dayEnd = getDayEndTs(dateKey)
          const snapped = Math.max(dayStart, Math.min(dayEnd - SNAP_MS, snapTimestamp(anchorTs, SNAP_MINUTES)))
          const gap = getGapBoundsAround(snapped + 1, entries, dayStart, dayEnd)
          const start = Math.max(gap.start, snapped)
          const end = Math.min(gap.end, start + 30 * MINUTE_MS)
          if (end > start) {
            onRequestCreate(start, end)
          }
        } else if (entry) {
          onRequestEdit(entry)
        }
      }
    }

    const handlePointerCancel = (e: PointerEvent) => {
      const inter = interactionRef.current
      if (!inter || e.pointerId !== inter.pointerId) return
      cleanupInteraction()
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', handlePointerCancel)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerCancel)
    }
  })

  const startInteraction = (
    e: React.PointerEvent,
    params: Omit<PendingInteraction, 'pointerType' | 'pointerId' | 'startClientX' | 'startClientY' | 'activated' | 'longPressTimer'>,
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.stopPropagation()

    const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen'
    const inter: PendingInteraction = {
      ...params,
      pointerType: e.pointerType,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      activated: false,
      longPressTimer: null,
    }

    if (isTouch) {
      inter.longPressTimer = window.setTimeout(() => {
        const current = interactionRef.current
        if (!current || current.pointerId !== e.pointerId) return
        current.activated = true
        setIsTouchDragging(true)
        if ('vibrate' in navigator) {
          try {
            navigator.vibrate(16)
          } catch {
            // 忽略部分浏览器震动权限限制
          }
        }
        computeAndSetPreview(current, current.startClientX, current.startClientY)
      }, 280)
    }

    interactionRef.current = inter
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[var(--bg-canvas)] select-none">
      {/* 移动端长按拖拽提示条 */}
      {isTouchDragging && (
        <div className="px-3 py-1.5 text-xs text-center font-medium bg-[var(--accent-primary)] text-white">
          已进入拖拽模式，滑动调整时间后松手保存
        </div>
      )}

      {/* 统一滚动容器（包含吸顶日期头与 24h 网格） */}
      <div
        ref={scrollContainerRef}
        className={`flex-1 overflow-auto relative ${isTouchDragging ? 'touch-none' : ''}`}
      >
        <div className={viewMode === 'week' ? 'min-w-[880px]' : 'w-full'}>
          {/* 吸顶日期表头 */}
          <div className="sticky top-0 z-30 flex border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-sm">
            <div className="w-14 shrink-0 sticky left-0 z-40 bg-[var(--bg-surface)] border-r border-[var(--border-subtle)] flex items-center justify-center text-[11px] text-[var(--text-muted)]">
              时刻
            </div>
            <div
              className="flex-1 grid"
              style={{ gridTemplateColumns: `repeat(${dateKeys.length}, minmax(0, 1fr))` }}
            >
              {dateKeys.map((dk) => {
                const { shortDate, weekday } = getDateLabel(dk)
                const isToday = dk === todayKey
                const isSelected = dk === selectedDateKey
                const daySegments = getDaySegments(entries, dk)
                const totalMs = daySegments.reduce((acc, s) => acc + (s.segmentEnd - s.segmentStart), 0)

                return (
                  <button
                    key={dk}
                    type="button"
                    onClick={() => onSelectDateKey(dk)}
                    className={`px-2 py-2 text-left border-r last:border-r-0 border-[var(--border-subtle)] transition cursor-pointer flex items-center justify-between gap-1 ${
                      isSelected && viewMode === 'week' ? 'bg-[var(--accent-primary)]/8' : ''
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-flex items-center justify-center px-1.5 py-0.5 rounded-md text-xs font-semibold ${
                          isToday
                            ? 'bg-[var(--accent-primary)] text-white'
                            : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {shortDate}
                      </span>
                      <span className="text-xs text-[var(--text-secondary)]">{weekday}</span>
                    </div>
                    <span className="text-[11px] text-[var(--text-muted)] font-mono">
                      {totalMs > 0 ? formatDurationCompact(totalMs) : '0m'}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* 24 小时主体网格 */}
          <div className="flex relative" style={{ height: `${TOTAL_HEIGHT}px` }}>
            {/* 左侧时刻标尺（横向滚动时吸左固定） */}
            <div className="w-14 shrink-0 sticky left-0 z-20 bg-[var(--bg-canvas)] border-r border-[var(--border-subtle)] relative">
              {Array.from({ length: 24 }, (_, hour) => (
                <div
                  key={hour}
                  className="absolute left-0 right-0 pr-2 text-right text-[11px] text-[var(--text-muted)] font-mono -translate-y-2"
                  style={{ top: `${hour * HOUR_HEIGHT}px` }}
                >
                  {hour === 0 ? '' : `${String(hour).padStart(2, '0')}:00`}
                </div>
              ))}
            </div>

            {/* 日期列区域 */}
            <div
              className="flex-1 grid relative"
              style={{ gridTemplateColumns: `repeat(${dateKeys.length}, minmax(0, 1fr))` }}
            >
              {dateKeys.map((dk) => {
                const dayStart = getDayStartTs(dk)
                const dayEnd = getDayEndTs(dk)
                const segments = getDaySegments(entries, dk)
                const isToday = dk === todayKey
                const nowMinute = isToday ? (nowTs - dayStart) / MINUTE_MS : -1

                // 计算落在此列中的拖拽预览片段
                let previewSeg: { startMin: number; endMin: number; preview: DragPreview } | null = null
                if (dragPreview && dragPreview.endTime > dayStart && dragPreview.startTime < dayEnd) {
                  const s = Math.max(dayStart, dragPreview.startTime)
                  const e = Math.min(dayEnd, dragPreview.endTime)
                  previewSeg = {
                    startMin: (s - dayStart) / MINUTE_MS,
                    endMin: (e - dayStart) / MINUTE_MS,
                    preview: dragPreview,
                  }
                }

                return (
                  <div
                    key={dk}
                    ref={(el) => {
                      columnRefs.current[dk] = el
                    }}
                    onPointerDown={(e) => {
                      const { ts } = resolvePointerPosition(e.clientX, e.clientY, dk)
                      startInteraction(e, {
                        mode: 'create',
                        dateKey: dk,
                        anchorTs: ts,
                        grabOffsetMs: 0,
                      })
                    }}
                    className="relative border-r last:border-r-0 border-[var(--border-subtle)] cursor-crosshair"
                    style={{ height: `${TOTAL_HEIGHT}px` }}
                  >
                    {/* 整点与半点参考线 */}
                    {Array.from({ length: 24 }, (_, hour) => (
                      <div
                        key={hour}
                        className="absolute left-0 right-0 pointer-events-none"
                        style={{ top: `${hour * HOUR_HEIGHT}px`, height: `${HOUR_HEIGHT}px` }}
                      >
                        <div className="border-t border-[var(--border-subtle)]/75 w-full" />
                        <div
                          className="border-t border-dashed border-[var(--border-subtle)]/40 w-full"
                          style={{ marginTop: `${HOUR_HEIGHT / 2}px` }}
                        />
                      </div>
                    ))}

                    {/* 已有时间块切片 */}
                    {segments.map((seg) => {
                      const isBeingDragged =
                        dragPreview &&
                        dragPreview.mode !== 'create' &&
                        dragPreview.entryId === seg.entry.id

                      const cat = catMap.get(seg.entry.categoryId)
                      const color = cat?.color ?? '#3b82f6'
                      const topPx = (seg.startMinute / 60) * HOUR_HEIGHT
                      const heightPx = Math.max(18, ((seg.endMinute - seg.startMinute) / 60) * HOUR_HEIGHT)
                      const isCompact = heightPx < 36
                      const isCrossDay = seg.isClippedStart || seg.isClippedEnd

                      return (
                        <div
                          key={`${seg.entry.id}-${dk}`}
                          onPointerDown={(e) => {
                            const { ts } = resolvePointerPosition(e.clientX, e.clientY, dk)
                            startInteraction(e, {
                              mode: 'move',
                              dateKey: dk,
                              anchorTs: ts,
                              entry: seg.entry,
                              grabOffsetMs: ts - seg.entry.startTime,
                            })
                          }}
                          className={`group absolute left-1 right-1 rounded-lg px-2 py-1 overflow-hidden border transition-opacity cursor-grab active:cursor-grabbing ${
                            isBeingDragged ? 'opacity-30' : 'opacity-100 hover:shadow-md'
                          }`}
                          style={{
                            top: `${topPx}px`,
                            height: `${heightPx}px`,
                            backgroundColor: `${color}20`,
                            borderColor: `${color}66`,
                            borderLeftWidth: '3.5px',
                            borderLeftColor: color,
                          }}
                        >
                          {/* 顶部拉伸手柄（非跨天开头切片时启用） */}
                          {!seg.isClippedStart && (
                            <div
                              onPointerDown={(e) => {
                                const { ts } = resolvePointerPosition(e.clientX, e.clientY, dk)
                                startInteraction(e, {
                                  mode: 'resize-top',
                                  dateKey: dk,
                                  anchorTs: ts,
                                  entry: seg.entry,
                                  grabOffsetMs: 0,
                                })
                              }}
                              className="absolute top-0 left-0 right-0 h-2 cursor-ns-resize flex justify-center items-start opacity-0 group-hover:opacity-100"
                            >
                              <span
                                className="w-6 h-0.5 rounded-full mt-0.5"
                                style={{ backgroundColor: color }}
                              />
                            </div>
                          )}

                          <div className="flex items-start justify-between gap-1 text-xs leading-tight">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1 font-medium truncate text-[var(--text-primary)]">
                                <span style={{ color }} className="shrink-0">
                                  <CategoryIcon name={cat?.icon ?? 'Tag'} className="w-3 h-3" />
                                </span>
                                <span className="truncate">{seg.entry.title}</span>
                                {seg.isClippedStart && (
                                  <span title="续前日" className="text-[10px] text-[var(--text-muted)] shrink-0">
                                    <ArrowUpLeft className="w-3 h-3 inline" />
                                  </span>
                                )}
                                {seg.isClippedEnd && (
                                  <span title="跨次日" className="text-[10px] text-[var(--text-muted)] shrink-0">
                                    <ArrowDownRight className="w-3 h-3 inline" />
                                  </span>
                                )}
                              </div>
                              {!isCompact && (
                                <div className="text-[11px] text-[var(--text-secondary)] font-mono mt-0.5 truncate">
                                  {formatTimeHHMM(seg.segmentStart, dayStart)}–{formatTimeHHMM(seg.segmentEnd, dayStart)}
                                  {' · '}
                                  {formatDurationCompact(seg.segmentEnd - seg.segmentStart)}
                                  {isCrossDay ? ' (跨天)' : ''}
                                </div>
                              )}
                            </div>
                          </div>

                          {/* 底部拉伸手柄（非跨天结尾切片时启用） */}
                          {!seg.isClippedEnd && (
                            <div
                              onPointerDown={(e) => {
                                const { ts } = resolvePointerPosition(e.clientX, e.clientY, dk)
                                startInteraction(e, {
                                  mode: 'resize-bottom',
                                  dateKey: dk,
                                  anchorTs: ts,
                                  entry: seg.entry,
                                  grabOffsetMs: 0,
                                })
                              }}
                              className="absolute bottom-0 left-0 right-0 h-2 cursor-ns-resize flex justify-center items-end opacity-0 group-hover:opacity-100"
                            >
                              <span
                                className="w-6 h-0.5 rounded-full mb-0.5"
                                style={{ backgroundColor: color }}
                              />
                            </div>
                          )}
                        </div>
                      )
                    })}

                    {/* 拖拽实时预览框 */}
                    {previewSeg && (
                      <div
                        className="absolute left-1 right-1 rounded-lg px-2 py-1 pointer-events-none z-20 border-2 shadow-lg"
                        style={{
                          top: `${(previewSeg.startMin / 60) * HOUR_HEIGHT}px`,
                          height: `${Math.max(16, ((previewSeg.endMin - previewSeg.startMin) / 60) * HOUR_HEIGHT)}px`,
                          backgroundColor: `${catMap.get(previewSeg.preview.categoryId)?.color ?? '#3b82f6'}33`,
                          borderColor: catMap.get(previewSeg.preview.categoryId)?.color ?? '#3b82f6',
                        }}
                      >
                        <div className="text-xs font-semibold truncate text-[var(--text-primary)]">
                          {previewSeg.preview.title}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--text-primary)]">
                          {formatTimeHHMM(previewSeg.preview.startTime)}–{formatTimeHHMM(previewSeg.preview.endTime, dayStart)}
                        </div>
                      </div>
                    )}

                    {/* 当前时间指示红线 */}
                    {isToday && nowMinute >= 0 && nowMinute <= 1440 && (
                      <div
                        className="absolute left-0 right-0 pointer-events-none z-20 flex items-center"
                        style={{ top: `${(nowMinute / 60) * HOUR_HEIGHT}px` }}
                      >
                        <span className="w-2 h-2 rounded-full bg-[var(--now-line)] -ml-1 shrink-0" />
                        <div className="h-[1.5px] flex-1 bg-[var(--now-line)]" />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
