import { computed, reactive, watch } from 'vue'
import type { CabinetSpec, DragSource, Herb, Layout, LayoutReport, WeightClass } from './types'
import { DEFAULT_HERBS } from './data/herbs'
import { DEFAULT_CABINETS } from './data/rules'
import { validateLayout } from './engine/rules'
import { autoLayout } from './engine/autoLayout'
import { allDrawerIds, drawerId } from './engine/geometry'

const LS = {
  herbs: 'doupu.herbs.v1',
  cabinets: 'doupu.cabinets.v1',
  active: 'doupu.activeCabinet.v1',
  layouts: 'doupu.layouts.v1'
}

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

interface State {
  herbs: Herb[]
  cabinets: CabinetSpec[]
  activeCabinetId: string
  /** 每个柜子各自的斗谱 */
  layouts: Record<string, Layout>
  tab: 'herbs' | 'cabinet' | 'layout'
}

const state = reactive<State>({
  herbs: load(LS.herbs, DEFAULT_HERBS),
  cabinets: load(LS.cabinets, DEFAULT_CABINETS),
  activeCabinetId: load(LS.active, DEFAULT_CABINETS[1].id),
  layouts: load(LS.layouts, {}),
  tab: 'layout'
})

function persist() {
  try {
    localStorage.setItem(LS.herbs, JSON.stringify(state.herbs))
    localStorage.setItem(LS.cabinets, JSON.stringify(state.cabinets))
    localStorage.setItem(LS.active, JSON.stringify(state.activeCabinetId))
    localStorage.setItem(LS.layouts, JSON.stringify(state.layouts))
  } catch (e) {
    // 存储超限时给出可见提示,不静默
    console.error('斗谱数据写入浏览器存储失败', e)
  }
}
// 兜底:状态变化后统一持久化(深度 watch,微任务刷新时合并写入)
watch(() => state, persist, { deep: true })
// 首次进入先写一次,保证初始示例数据也落盘
persist()

// ── 派生 ─────────────────────────────────────────────────
const activeCabinet = computed<CabinetSpec>(
  () => state.cabinets.find((c) => c.id === state.activeCabinetId) ?? state.cabinets[0]
)

function emptyLayout(spec: CabinetSpec): Layout {
  const layout: Layout = {}
  for (const id of allDrawerIds(spec)) layout[id] = new Array(spec.cells).fill(null)
  return layout
}

const activeLayout = computed<Layout>(() => {
  const spec = activeCabinet.value
  if (!state.layouts[spec.id]) state.layouts[spec.id] = emptyLayout(spec)
  // 规格可能被改过:补齐/截断
  const layout = state.layouts[spec.id]
  for (const id of allDrawerIds(spec)) {
    if (!layout[id]) layout[id] = new Array(spec.cells).fill(null)
    if (layout[id].length !== spec.cells) {
      const next = new Array(spec.cells).fill(null)
      layout[id].slice(0, spec.cells).forEach((v, i) => (next[i] = v))
      layout[id] = next
    }
  }
  return layout
})

const report = computed<LayoutReport>(() =>
  validateLayout(state.herbs, activeCabinet.value, activeLayout.value)
)

const herbMap = computed(() => new Map(state.herbs.map((h) => [h.id, h])))

const placedIds = computed(() => {
  const set = new Set<string>()
  for (const arr of Object.values(activeLayout.value)) for (const id of arr) if (id) set.add(id)
  return set
})

const unplacedHerbs = computed(() => state.herbs.filter((h) => !placedIds.value.has(h.id)))

// ── 药材 CRUD ────────────────────────────────────────────
let herbSeq = 1
function nextHerbId(): string {
  const ids = new Set(state.herbs.map((h) => h.id))
  let id = ''
  do id = 'X' + String(herbSeq++).padStart(3, '0')
  while (ids.has(id))
  return id
}

function upsertHerb(herb: Herb): void {
  const i = state.herbs.findIndex((h) => h.id === herb.id)
  if (i >= 0) state.herbs[i] = { ...herb }
  else state.herbs.push({ ...herb, id: herb.id || nextHerbId() })
}

function deleteHerb(id: string): void {
  state.herbs = state.herbs.filter((h) => h.id !== id)
  for (const layout of Object.values(state.layouts))
    for (const arr of Object.values(layout)) arr.forEach((v, i) => v === id && (arr[i] = null))
}

function resetHerbs(): void {
  state.herbs = JSON.parse(JSON.stringify(DEFAULT_HERBS))
}

// ── 药柜 CRUD ────────────────────────────────────────────
let cabSeq = 1
function nextCabinetId(): string {
  const ids = new Set(state.cabinets.map((c) => c.id))
  let id = ''
  do id = 'cab-custom-' + cabSeq++
  while (ids.has(id))
  return id
}

function saveCabinet(spec: Omit<CabinetSpec, 'id'> & { id?: string }): string {
  if (spec.id) {
    const i = state.cabinets.findIndex((c) => c.id === spec.id)
    if (i >= 0) state.cabinets[i] = { ...state.cabinets[i], ...spec, id: spec.id }
    return spec.id
  }
  const id = nextCabinetId()
  state.cabinets.push({ ...spec, id })
  return id
}

function deleteCabinet(id: string): void {
  const cab = state.cabinets.find((c) => c.id === id)
  if (cab?.preset) return
  state.cabinets = state.cabinets.filter((c) => c.id !== id)
  delete state.layouts[id]
  if (state.activeCabinetId === id) state.activeCabinetId = state.cabinets[0].id
}

function selectCabinet(id: string): void {
  state.activeCabinetId = id
}

// ── 斗谱操作 ─────────────────────────────────────────────
function runAutoLayout(): string[] {
  const { layout, unplaced } = autoLayout(state.herbs, activeCabinet.value)
  state.layouts[activeCabinet.value.id] = layout
  return unplaced
}

function clearLayout(): void {
  state.layouts[activeCabinet.value.id] = emptyLayout(activeCabinet.value)
}

/**
 * 拖拽落格:
 * - 药盘 -> 空格:放入
 * - 药盘 -> 有格:放入,原药退回药盘
 * - 柜内 -> 空格:移动
 * - 柜内 -> 有格:交换
 */
function moveHerb(source: DragSource, targetDid: string, targetCell: number): void {
  const layout = activeLayout.value
  const target = layout[targetDid]
  if (!target) return
  const occupant = target[targetCell]

  if (source.type === 'cell' && source.drawerId && source.cellIndex !== undefined) {
    const src = layout[source.drawerId]
    if (!src) return
    src[source.cellIndex] = occupant ?? null
    target[targetCell] = source.herbId
  } else {
    target[targetCell] = source.herbId
    // occupant 自然被挤出,回到药盘(无需额外处理,它已不在任何格子)
  }
}

function removeFromLayout(herbId: string): void {
  const layout = activeLayout.value
  for (const arr of Object.values(layout))
    arr.forEach((v, i) => v === herbId && (arr[i] = null))
}

// ── 导入导出 ─────────────────────────────────────────────
function exportJson(): string {
  return JSON.stringify(
    { herbs: state.herbs, cabinets: state.cabinets, layouts: state.layouts },
    null,
    2
  )
}

function importJson(text: string): void {
  const data = JSON.parse(text)
  if (Array.isArray(data.herbs)) state.herbs = data.herbs
  if (Array.isArray(data.cabinets)) state.cabinets = data.cabinets
  if (data.layouts) state.layouts = data.layouts
  if (!state.cabinets.find((c) => c.id === state.activeCabinetId))
    state.activeCabinetId = state.cabinets[0].id
}

const WEIGHT_TEXT: Record<string, WeightClass> = {
  重: 'heavy', heavy: 'heavy', 质重: 'heavy',
  轻: 'light', light: 'light', 质轻: 'light',
  普通: 'normal', normal: 'normal', 中: 'normal'
}

/** CSV 表头:正名,别名,功效类,质地,频次 */
function importCsv(text: string): { added: number; skipped: string[] } {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim())
  const skipped: string[] = []
  let added = 0
  const existing = new Set(state.herbs.map((h) => h.name))
  lines.forEach((line, idx) => {
    const cols = line.split(',').map((s) => s.trim())
    if (idx === 0 && cols[0].includes('正名')) return
    const [name, alias, category, weight, freq] = cols
    if (!name) return
    if (existing.has(name)) {
      skipped.push(name)
      return
    }
    const f = parseInt(freq, 10)
    state.herbs.push({
      id: nextHerbId(),
      name,
      alias: alias ? alias.split(/[\/、,;；]/).map((s) => s.trim()).filter(Boolean) : [],
      category: category || '其他',
      weight: WEIGHT_TEXT[weight] ?? 'normal',
      frequency: Number.isFinite(f) ? f : 100
    })
    existing.add(name)
    added++
  })
  return { added, skipped }
}

function exportCsv(): string {
  const head = '正名,别名,功效类,质地,频次'
  const w: Record<WeightClass, string> = { heavy: '重', light: '轻', normal: '普通' }
  const rows = state.herbs.map((h) =>
    [h.name, h.alias.join('、'), h.category, w[h.weight], h.frequency].join(',')
  )
  return [head, ...rows].join('\n')
}

export const store = {
  state,
  activeCabinet,
  activeLayout,
  report,
  herbMap,
  unplacedHerbs,
  upsertHerb,
  deleteHerb,
  resetHerbs,
  saveCabinet,
  deleteCabinet,
  selectCabinet,
  runAutoLayout,
  clearLayout,
  moveHerb,
  removeFromLayout,
  exportJson,
  importJson,
  importCsv,
  exportCsv,
  drawerId
}

// 便于浏览器控制台调试与自动化测试
if (typeof window !== 'undefined') {
  ;(window as unknown as { __doupuStore?: typeof store }).__doupuStore = store
}
