import { describe, it, expect } from 'vitest'
import { buildBackupJson, parseBackupJson, buildEntriesCsv } from '../exportImport'
import { DEFAULT_CATEGORIES, DEFAULT_TIMER_PRESETS } from '../defaults'
import { getDayStartTs, HOUR_MS } from '../../core/timeEngine'
import type { TimeEntry } from '../../types/time'

describe('exportImport 备份与 CSV 导出', () => {
  it('JSON 备份导出后可无损解析与校验', () => {
    const dayStart = getDayStartTs('2026-12-06')
    const entries: TimeEntry[] = [
      {
        id: 'e1',
        title: '代码架构设计',
        categoryId: 'work',
        tags: ['架构', 'TimeLog'],
        note: '完成时间轴设计',
        startTime: dayStart + 9 * HOUR_MS,
        endTime: dayStart + 11 * HOUR_MS,
        source: 'timeline',
        createdAt: dayStart,
        updatedAt: dayStart,
      },
    ]

    const json = buildBackupJson({
      categories: DEFAULT_CATEGORIES,
      entries,
      dailyNotes: [{ dateKey: '2026-12-06', content: '高效的一天', updatedAt: dayStart }],
      timerPresets: DEFAULT_TIMER_PRESETS,
    })

    const restored = parseBackupJson(json)
    expect(restored.categories).toHaveLength(DEFAULT_CATEGORIES.length)
    expect(restored.entries).toHaveLength(1)
    expect(restored.entries[0].title).toBe('代码架构设计')
    expect(restored.dailyNotes[0].content).toBe('高效的一天')
  })

  it('无效备份 JSON 会抛出清晰错误', () => {
    expect(() => parseBackupJson('not json')).toThrow()
    expect(() => parseBackupJson('{"version": 2}')).toThrow()
  })

  it('CSV 导出包含 BOM 并正确转义逗号与双引号', () => {
    const dayStart = getDayStartTs('2026-12-06')
    const entries: TimeEntry[] = [
      {
        id: 'e1',
        title: '需求评审, "关键会议"',
        categoryId: 'work',
        tags: ['沟通'],
        note: '第一行\n第二行',
        startTime: dayStart + 14 * HOUR_MS,
        endTime: dayStart + 15.5 * HOUR_MS,
        source: 'timer',
        createdAt: dayStart,
        updatedAt: dayStart,
      },
    ]
    const csv = buildEntriesCsv(entries, DEFAULT_CATEGORIES)
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain('"需求评审, ""关键会议"""')
    expect(csv).toContain('90')
    expect(csv).toContain('工作')
  })
})
