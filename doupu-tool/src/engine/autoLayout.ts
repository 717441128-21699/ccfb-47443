import type { CabinetSpec, Herb, Layout } from '../types'
import {
  allDrawerIds,
  bottomTwoRows,
  drawerId,
  isMiddleRow,
  middleRows,
  neighborDrawers
} from './geometry'
import { isConfusable, tabooSource } from './rules'

interface Cell {
  drawer: string
  index: number
  row: number
  col: number
}

export interface AutoResult {
  layout: Layout
  unplaced: string[]
}

export function autoLayout(herbs: Herb[], spec: CabinetSpec): AutoResult {
  const drawerIds = allDrawerIds(spec)
  const layout: Layout = {}
  for (const id of drawerIds) layout[id] = new Array(spec.cells).fill(null)

  // 预计算:每个抽屉的邻居、每个格子的基础偏好、行/列信息
  const neighborOf = new Map<string, string[]>()
  for (const id of drawerIds) neighborOf.set(id, neighborDrawers(spec, id))
  const midRows = middleRows(spec)
  const midCenter = midRows.length ? (midRows[0] + midRows[midRows.length - 1]) / 2 : (spec.rows - 1) / 2
  const colCenter = (spec.cols - 1) / 2
  const bottom = new Set(bottomTwoRows(spec))
  const lastRow = spec.rows - 1

  const cells: Cell[] = []
  for (let r = 0; r < spec.rows; r++) {
    for (let c = 0; c < spec.cols; c++) {
      for (let i = 0; i < spec.cells; i++) {
        cells.push({ drawer: drawerId(r, c), index: i, row: r, col: c })
      }
    }
  }
  const cellKey = (cell: Cell) => cell.drawer + ':' + cell.index
  const preference = new Map<string, number>(
    cells.map((cell) => [
      cellKey(cell),
      (Math.abs(cell.row - midCenter) * spec.cols + Math.abs(cell.col - colCenter)) * 0.5
    ])
  )

  const byId = new Map(herbs.map((h) => [h.id, h]))
  const occupied = new Set<string>()
  const herbCell = new Map<string, Cell>() // 已放置药材 id -> 格子
  // 每个抽屉里已放药材 id
  const placedInDrawer = new Map<string, string[]>(drawerIds.map((id) => [id, []]))
  // 每个功效类已放置的格子(用于同类相聚)
  const catCells = new Map<string, Cell[]>()

  const topN = Math.max(1, Math.round(herbs.length * 0.2))
  const highFreq = new Set(
    [...herbs].sort((a, b) => b.frequency - a.frequency).slice(0, topN).map((h) => h.id)
  )

  // ── 单味药在某格的硬规矩代价 ───────────────────────────
  const hardCostAt = (h: Herb, cell: Cell): number => {
    let cost = 0
    if (h.weight === 'heavy' && !bottom.has(cell.row)) cost += 100000
    if (h.weight === 'light' && cell.row === lastRow) cost += 100000
    const scope = [cell.drawer, ...(neighborOf.get(cell.drawer) ?? [])]
    for (const did of scope) {
      const sameDrawer = did === cell.drawer
      for (const oid of placedInDrawer.get(did) ?? []) {
        const other = byId.get(oid)!
        if (tabooSource(h.name, other.name)) cost += sameDrawer ? 50000 : 20000
        if (isConfusable(h.name, other.name)) cost += sameDrawer ? 30000 : 15000
      }
    }
    return cost
  }

  // ── 软规则代价 ────────────────────────────────────────
  const softCostAt = (h: Herb, cell: Cell): number => {
    let cost = preference.get(cellKey(cell)) ?? 0
    const sameCat = catCells.get(h.category)
    if (sameCat && sameCat.length) {
      let nearest = Infinity
      for (const loc of sameCat) {
        const d = Math.abs(loc.row - cell.row) + Math.abs(loc.col - cell.col)
        if (d < nearest) nearest = d
      }
      cost += nearest * 6
    }
    if (highFreq.has(h.id) && h.weight !== 'heavy' && !isMiddleRow(spec, cell.row)) {
      cost += Math.abs(cell.row - midCenter) * 90
    }
    return cost
  }

  const findBest = (h: Herb): { cell: Cell; hard: number; score: number } | null => {
    let best: Cell | null = null
    let bestScore = Infinity
    let bestHard = -1
    for (const cell of cells) {
      if (occupied.has(cellKey(cell))) continue
      const hard = hardCostAt(h, cell)
      const score = hard * 1000 + softCostAt(h, cell)
      if (score < bestScore) {
        bestScore = score
        bestHard = hard
        best = cell
      }
    }
    return best ? { cell: best, hard: bestHard, score: bestScore } : null
  }

  const commit = (h: Herb, cell: Cell) => {
    layout[cell.drawer][cell.index] = h.id
    occupied.add(cellKey(cell))
    herbCell.set(h.id, cell)
    placedInDrawer.get(cell.drawer)!.push(h.id)
    if (!catCells.has(h.category)) catCells.set(h.category, [])
    catCells.get(h.category)!.push(cell)
  }

  // 排序:质重先放;其余高频优先、同类成块
  const heavies = herbs.filter((h) => h.weight === 'heavy').sort((a, b) => b.frequency - a.frequency)
  const catWeight = new Map<string, number>()
  for (const h of herbs) catWeight.set(h.category, (catWeight.get(h.category) ?? 0) + h.frequency)
  const rest = herbs.filter((h) => h.weight !== 'heavy').sort((a, b) => {
    const fa = highFreq.has(a.id) ? 0 : 1
    const fb = highFreq.has(b.id) ? 0 : 1
    if (fa !== fb) return fa - fb
    const cw = (catWeight.get(b.category) ?? 0) - (catWeight.get(a.category) ?? 0)
    if (cw !== 0) return cw
    return b.frequency - a.frequency
  })

  const unplaced: string[] = []
  const deferred: Herb[] = []

  // 第一遍:只接受零硬规矩代价的位置
  for (const h of [...heavies, ...rest]) {
    const r = findBest(h)
    if (!r) {
      unplaced.push(h.id)
      continue
    }
    if (r.hard > 0) {
      deferred.push(h)
      continue
    }
    commit(h, r.cell)
  }
  // 第二遍:容量不足时,取违例最少的位置
  for (const h of deferred) {
    const r = findBest(h)
    if (!r) {
      unplaced.push(h.id)
      continue
    }
    commit(h, r.cell)
  }

  return { layout, unplaced }
}
