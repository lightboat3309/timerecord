import type { Category, DailyNote, TimeEntry, TimerPreset } from '../types/time'
import { MINUTE_MS, toDateKey } from '../core/timeEngine'

export interface BackupPayload {
  version: 1
  exportedAt: string
  categories: Category[]
  entries: TimeEntry[]
  dailyNotes: DailyNote[]
  timerPresets: TimerPreset[]
}

/** 生成全量 JSON 备份字符串 */
export function buildBackupJson(data: {
  categories: Category[]
  entries: TimeEntry[]
  dailyNotes: DailyNote[]
  timerPresets: TimerPreset[]
}): string {
  const payload: BackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    categories: data.categories,
    entries: data.entries,
    dailyNotes: data.dailyNotes,
    timerPresets: data.timerPresets,
  }
  return JSON.stringify(payload, null, 2)
}

/** 解析并校验导入的 JSON 备份数据 */
export function parseBackupJson(rawText: string): BackupPayload {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch {
    throw new Error('JSON 格式无效，无法解析备份文件。')
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('备份文件内容结构无效。')
  }

  const obj = parsed as Record<string, unknown>
  if (obj.version !== 1) {
    throw new Error('不支持的备份文件版本。')
  }
  if (!Array.isArray(obj.categories) || !Array.isArray(obj.entries)) {
    throw new Error('备份文件缺少必需的 categories 或 entries 字段。')
  }

  for (const cat of obj.categories) {
    if (!cat || typeof cat !== 'object' || typeof (cat as Category).id !== 'string' || typeof (cat as Category).name !== 'string') {
      throw new Error('备份中的分类数据格式有误。')
    }
  }

  for (const entry of obj.entries) {
    const e = entry as Partial<TimeEntry>
    if (
      !entry ||
      typeof entry !== 'object' ||
      typeof e.id !== 'string' ||
      typeof e.startTime !== 'number' ||
      typeof e.endTime !== 'number' ||
      e.endTime <= e.startTime
    ) {
      throw new Error('备份中的时间记录包含无效起止时间或缺失字段。')
    }
  }

  return {
    version: 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    categories: obj.categories as Category[],
    entries: obj.entries as TimeEntry[],
    dailyNotes: Array.isArray(obj.dailyNotes) ? (obj.dailyNotes as DailyNote[]) : [],
    timerPresets: Array.isArray(obj.timerPresets) ? (obj.timerPresets as TimerPreset[]) : [],
  }
}

function escapeCsvCell(value: string): string {
  if (value.includes('"') || value.includes(',') || value.includes('\n') || value.includes('\r')) {
    return `"${value.replace(/"/g, '""')}"`
  }
  return value
}

function formatIsoLocal(ts: number): string {
  const d = new Date(ts)
  const datePart = toDateKey(ts)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${datePart} ${hh}:${mm}`
}

/** 生成带 UTF-8 BOM 的 CSV 明细文本（兼容 Excel 直接打开） */
export function buildEntriesCsv(entries: TimeEntry[], categories: Category[]): string {
  const catMap = new Map(categories.map((c) => [c.id, c.name]))
  const header = ['开始日期', '开始时间', '结束时间', '时长(分钟)', '分类', '标签', '标题', '备注', '来源']

  const sorted = [...entries].sort((a, b) => a.startTime - b.startTime)
  const rows = sorted.map((entry) => {
    const durationMin = Math.round((entry.endTime - entry.startTime) / MINUTE_MS)
    const cells = [
      toDateKey(entry.startTime),
      formatIsoLocal(entry.startTime),
      formatIsoLocal(entry.endTime),
      String(durationMin),
      catMap.get(entry.categoryId) ?? '未分类',
      entry.tags.join('; '),
      entry.title,
      entry.note,
      entry.source === 'timer' ? '计时器' : '时间轴',
    ]
    return cells.map(escapeCsvCell).join(',')
  })

  return '\uFEFF' + [header.join(','), ...rows].join('\r\n')
}

/** 触发浏览器文件下载 */
export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
