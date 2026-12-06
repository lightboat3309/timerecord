import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type {
  ActiveTimerState,
  Category,
  DailyNote,
  ThemeMode,
  TimeEntry,
  TimerPreset,
} from '../types/time'
import { DEFAULT_CATEGORIES, DEFAULT_TIMER_PRESETS } from './defaults'

const DB_NAME = 'timelog_db'
const DB_VERSION = 1
const FALLBACK_KEY = 'timelog_local_fallback_v1'

interface MetaRecord {
  key: string
  value: unknown
}

interface TimeLogDB extends DBSchema {
  entries: {
    key: string
    value: TimeEntry
    indexes: { 'by-startTime': number; 'by-categoryId': string }
  }
  categories: {
    key: string
    value: Category
  }
  dailyNotes: {
    key: string
    value: DailyNote
  }
  timerPresets: {
    key: string
    value: TimerPreset
  }
  meta: {
    key: string
    value: MetaRecord
  }
}

export interface InitialAppData {
  categories: Category[]
  entries: TimeEntry[]
  dailyNotes: DailyNote[]
  timerPresets: TimerPreset[]
  activeTimer: ActiveTimerState | null
  themeMode: ThemeMode
}

let dbPromise: Promise<IDBPDatabase<TimeLogDB>> | null = null
let useFallback = false

function readFallbackStore(): InitialAppData {
  try {
    const raw = localStorage.getItem(FALLBACK_KEY)
    if (raw) {
      return JSON.parse(raw) as InitialAppData
    }
  } catch {
    // 忽略异常并初始化默认结构
  }
  const initial: InitialAppData = {
    categories: [...DEFAULT_CATEGORIES],
    entries: [],
    dailyNotes: [],
    timerPresets: [...DEFAULT_TIMER_PRESETS],
    activeTimer: null,
    themeMode: 'system',
  }
  writeFallbackStore(initial)
  return initial
}

function writeFallbackStore(data: InitialAppData): void {
  try {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(data))
  } catch {
    // 极端隐私模式禁止写入时保持内存可用
  }
}

export async function getDb(): Promise<IDBPDatabase<TimeLogDB> | null> {
  if (useFallback) return null
  try {
    if (!dbPromise) {
      dbPromise = openDB<TimeLogDB>(DB_NAME, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains('entries')) {
            const store = db.createObjectStore('entries', { keyPath: 'id' })
            store.createIndex('by-startTime', 'startTime')
            store.createIndex('by-categoryId', 'categoryId')
          }
          if (!db.objectStoreNames.contains('categories')) {
            db.createObjectStore('categories', { keyPath: 'id' })
          }
          if (!db.objectStoreNames.contains('dailyNotes')) {
            db.createObjectStore('dailyNotes', { keyPath: 'dateKey' })
          }
          if (!db.objectStoreNames.contains('timerPresets')) {
            db.createObjectStore('timerPresets', { keyPath: 'id' })
          }
          if (!db.objectStoreNames.contains('meta')) {
            db.createObjectStore('meta', { keyPath: 'key' })
          }
        },
      })
    }
    return await dbPromise
  } catch {
    useFallback = true
    return null
  }
}

/** 初始化并加载全量本地数据（首次启动自动写入默认分类与预设模板，file:// 下 IndexedDB 不可用时自动降级 localStorage） */
export async function loadInitialData(): Promise<InitialAppData> {
  const db = await getDb()
  if (!db) {
    const data = readFallbackStore()
    return {
      ...data,
      categories: [...data.categories].sort((a, b) => a.order - b.order),
      entries: [...data.entries].sort((a, b) => a.startTime - b.startTime),
      timerPresets: [...data.timerPresets].sort((a, b) => a.order - b.order),
    }
  }

  const seeded = await db.get('meta', 'seeded')

  if (!seeded) {
    const tx = db.transaction(['categories', 'timerPresets', 'meta'], 'readwrite')
    for (const cat of DEFAULT_CATEGORIES) {
      await tx.objectStore('categories').put(cat)
    }
    for (const preset of DEFAULT_TIMER_PRESETS) {
      await tx.objectStore('timerPresets').put(preset)
    }
    await tx.objectStore('meta').put({ key: 'seeded', value: true })
    await tx.done
  }

  const [categories, entries, dailyNotes, timerPresets, timerMeta, themeMeta] = await Promise.all([
    db.getAll('categories'),
    db.getAll('entries'),
    db.getAll('dailyNotes'),
    db.getAll('timerPresets'),
    db.get('meta', 'activeTimer'),
    db.get('meta', 'themeMode'),
  ])

  return {
    categories: categories.sort((a, b) => a.order - b.order),
    entries: entries.sort((a, b) => a.startTime - b.startTime),
    dailyNotes,
    timerPresets: timerPresets.sort((a, b) => a.order - b.order),
    activeTimer: (timerMeta?.value as ActiveTimerState | null) ?? null,
    themeMode: (themeMeta?.value as ThemeMode) ?? 'system',
  }
}

export async function putEntry(entry: TimeEntry): Promise<void> {
  const db = await getDb()
  if (!db) {
    const store = readFallbackStore()
    store.entries = [...store.entries.filter((e) => e.id !== entry.id), entry]
    writeFallbackStore(store)
    return
  }
  await db.put('entries', entry)
}

export async function deleteEntryById(id: string): Promise<void> {
  const db = await getDb()
  if (!db) {
    const store = readFallbackStore()
    store.entries = store.entries.filter((e) => e.id !== id)
    writeFallbackStore(store)
    return
  }
  await db.delete('entries', id)
}

/** 原子化应用多条记录增删改（用于计时器覆盖冲突等操作） */
export async function batchMutateEntries(params: {
  upsert?: TimeEntry[]
  deleteIds?: string[]
}): Promise<void> {
  const db = await getDb()
  if (!db) {
    const store = readFallbackStore()
    const delSet = new Set(params.deleteIds ?? [])
    const upsertMap = new Map((params.upsert ?? []).map((e) => [e.id, e]))
    const remaining = store.entries.filter((e) => !delSet.has(e.id) && !upsertMap.has(e.id))
    store.entries = [...remaining, ...(params.upsert ?? [])]
    writeFallbackStore(store)
    return
  }
  const tx = db.transaction('entries', 'readwrite')
  for (const id of params.deleteIds ?? []) {
    await tx.store.delete(id)
  }
  for (const entry of params.upsert ?? []) {
    await tx.store.put(entry)
  }
  await tx.done
}

export async function saveCategories(categories: Category[]): Promise<void> {
  const db = await getDb()
  if (!db) {
    const store = readFallbackStore()
    store.categories = categories
    writeFallbackStore(store)
    return
  }
  const tx = db.transaction('categories', 'readwrite')
  await tx.store.clear()
  for (const cat of categories) {
    await tx.store.put(cat)
  }
  await tx.done
}

export async function putDailyNote(note: DailyNote): Promise<void> {
  const db = await getDb()
  if (!db) {
    const store = readFallbackStore()
    store.dailyNotes = [...store.dailyNotes.filter((n) => n.dateKey !== note.dateKey), note]
    writeFallbackStore(store)
    return
  }
  await db.put('dailyNotes', note)
}

export async function saveTimerPresets(presets: TimerPreset[]): Promise<void> {
  const db = await getDb()
  if (!db) {
    const store = readFallbackStore()
    store.timerPresets = presets
    writeFallbackStore(store)
    return
  }
  const tx = db.transaction('timerPresets', 'readwrite')
  await tx.store.clear()
  for (const p of presets) {
    await tx.store.put(p)
  }
  await tx.done
}

export async function saveActiveTimer(timer: ActiveTimerState | null): Promise<void> {
  const db = await getDb()
  if (!db) {
    const store = readFallbackStore()
    store.activeTimer = timer
    writeFallbackStore(store)
    return
  }
  await db.put('meta', { key: 'activeTimer', value: timer })
}

export async function saveThemeMode(mode: ThemeMode): Promise<void> {
  const db = await getDb()
  if (!db) {
    const store = readFallbackStore()
    store.themeMode = mode
    writeFallbackStore(store)
    return
  }
  await db.put('meta', { key: 'themeMode', value: mode })
}

/** 全量替换导入备份数据 */
export async function replaceAllData(data: {
  categories: Category[]
  entries: TimeEntry[]
  dailyNotes: DailyNote[]
  timerPresets: TimerPreset[]
}): Promise<void> {
  const db = await getDb()
  if (!db) {
    const prev = readFallbackStore()
    writeFallbackStore({
      ...prev,
      categories: data.categories,
      entries: data.entries,
      dailyNotes: data.dailyNotes,
      timerPresets: data.timerPresets,
    })
    return
  }
  const tx = db.transaction(['categories', 'entries', 'dailyNotes', 'timerPresets', 'meta'], 'readwrite')
  await tx.objectStore('categories').clear()
  await tx.objectStore('entries').clear()
  await tx.objectStore('dailyNotes').clear()
  await tx.objectStore('timerPresets').clear()

  for (const cat of data.categories) await tx.objectStore('categories').put(cat)
  for (const entry of data.entries) await tx.objectStore('entries').put(entry)
  for (const note of data.dailyNotes) await tx.objectStore('dailyNotes').put(note)
  for (const preset of data.timerPresets) await tx.objectStore('timerPresets').put(preset)
  await tx.objectStore('meta').put({ key: 'seeded', value: true })
  await tx.done
}
