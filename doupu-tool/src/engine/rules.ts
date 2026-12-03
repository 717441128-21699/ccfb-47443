import type { CabinetSpec, Herb, Layout, LayoutReport, RuleIssue } from '../types'
import { CONFUSABLE_EXTRA, TABOO_PAIRS } from '../data/rules'
import {
  allDrawerIds,
  bottomTwoRows,
  cellsAdjacent,
  drawerId,
  isMiddleRow,
  neighborDrawers,
  parseDrawerId
} from './geometry'

// ── 禁忌关系索引 ─────────────────────────────────────────
const tabooMap = new Map<string, Map<string, string>>()

function addTaboo(a: string, b: string, source: string) {
  if (!tabooMap.has(a)) tabooMap.set(a, new Map())
  if (!tabooMap.has(b)) tabooMap.set(b, new Map())
  tabooMap.get(a)!.set(b, source)
  tabooMap.get(b)!.set(a, source)
}
for (const p of TABOO_PAIRS) addTaboo(p.a, p.b, p.source)

export function tabooSource(a: string, b: string): string | undefined {
  return tabooMap.get(a)?.get(b)
}

// ── 易混名 ───────────────────────────────────────────────
function differsByOneChar(a: string, b: string): boolean {
  if (a.length !== b.length || a === b || a.length < 2) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      diff++
      if (diff > 1) return false
    }
  }
  return diff === 1
}

const confusableExtra = CONFUSABLE_EXTRA.map(([a, b]) => `${a}|${b}`)

export function isConfusable(a: string, b: string): boolean {
  if (a === b) return false
  if (confusableExtra.includes(`${a}|${b}`) || confusableExtra.includes(`${b}|${a}`)) return true
  return differsByOneChar(a, b)
}

// ── 格子定位辅助 ─────────────────────────────────────────
export interface CellLoc {
  drawerId: string
  cell: number
}

export function locateAll(layout: Layout): Map<string, CellLoc> {
  const map = new Map<string, CellLoc>()
  for (const [did, arr] of Object.entries(layout)) {
    arr.forEach((hid, cell) => {
      if (hid) map.set(hid, { drawerId: did, cell })
    })
  }
  return map
}

// ── 全量校验 ─────────────────────────────────────────────
export function validateLayout(herbs: Herb[], spec: CabinetSpec, layout: Layout): LayoutReport {
  const hard: RuleIssue[] = []
  const soft: RuleIssue[] = []
  const byId = new Map(herbs.map((h) => [h.id, h]))
  const ids = allDrawerIds(spec)

  // 保证每个抽屉 key 存在且长度正确
  for (const id of ids) {
    if (!layout[id]) layout[id] = new Array(spec.cells).fill(null)
  }

  /** 某抽屉里所有药材 */
  const herbsIn = (id: string): Herb[] =>
    (layout[id] ?? [])
      .filter((x): x is string => !!x)
      .map((hid) => byId.get(hid))
      .filter((h): h is Herb => !!h)

  // 1. 十八反十九畏:同抽屉 + 相邻抽屉
  for (const id of ids) {
    const here = herbsIn(id)
    // 同抽屉两两
    for (let i = 0; i < here.length; i++) {
      for (let j = i + 1; j < here.length; j++) {
        const src = tabooSource(here[i].name, here[j].name)
        if (src) {
          hard.push({
            level: 'hard',
            rule: '十八反十九畏',
            message: `${here[i].name} 与 ${here[j].name} 属相犯(${src}),不可同放一个抽屉`,
            drawers: [id],
            herbIds: [here[i].id, here[j].id]
          })
        }
      }
    }
    // 相邻抽屉(每对抽屉只处理一次)
    for (const nid of neighborDrawers(spec, id)) {
      if (nid <= id) continue
      const there = herbsIn(nid)
      const seen = new Set<string>()
      for (const a of here) for (const b of there) {
        const src = tabooSource(a.name, b.name)
        const key = [a.id, b.id, id, nid].sort().join('|')
        if (src && !seen.has(key)) {
          seen.add(key)
          hard.push({
            level: 'hard',
            rule: '十八反十九畏',
            message: `${a.name} 与 ${b.name} 属相犯(${src}),抽屉 ${id} 与 ${nid} 不可相邻`,
            drawers: [id, nid],
            herbIds: [a.id, b.id]
          })
        }
      }
    }
  }

  // 2. 易混名:相邻格子(相邻抽屉 + 同抽屉)
  const pairSeen = new Set<string>()
  for (const id of ids) {
    const here = herbsIn(id)
    const checkPair = (a: Herb, b: Herb, d1: string, d2: string) => {
      if (!isConfusable(a.name, b.name)) return
      const key = [a.id, b.id].sort().join('|')
      if (pairSeen.has(key)) return
      pairSeen.add(key)
      hard.push({
        level: 'hard',
        rule: '易混名隔离',
        message: `${a.name} 与 ${b.name} 名字仅差一字易抓错,不可放在相邻格子`,
        drawers: d1 === d2 ? [d1] : [d1, d2],
        herbIds: [a.id, b.id]
      })
    }
    for (let i = 0; i < here.length; i++)
      for (let j = i + 1; j < here.length; j++) checkPair(here[i], here[j], id, id)
    for (const nid of neighborDrawers(spec, id)) {
      if (nid <= id) continue
      for (const a of here) for (const b of herbsIn(nid)) checkPair(a, b, id, nid)
    }
  }

  // 3/4. 质地硬规则
  const bottom = new Set(bottomTwoRows(spec))
  for (const id of ids) {
    const row = parseDrawerId(id).row
    for (const h of herbsIn(id)) {
      if (h.weight === 'heavy' && !bottom.has(row)) {
        hard.push({
          level: 'hard',
          rule: '质重下沉',
          message: `${h.name} 属矿石贝壳质重之品,只能放最下面两层(当前第 ${row + 1} 层)`,
          drawers: [id],
          herbIds: [h.id]
        })
      }
      if (h.weight === 'light' && row === spec.rows - 1) {
        hard.push({
          level: 'hard',
          rule: '质轻不上底',
          message: `${h.name} 属花叶质轻之品,不能放最下层`,
          drawers: [id],
          herbIds: [h.id]
        })
      }
    }
  }

  // 5. 同类相聚(软):统计每个功效类抽屉的离散度
  const catDrawers = new Map<string, Set<string>>()
  for (const [id, arr] of Object.entries(layout)) {
    for (const hid of arr) {
      if (!hid) continue
      const cat = byId.get(hid)?.category
      if (!cat) continue
      if (!catDrawers.has(cat)) catDrawers.set(cat, new Set())
      catDrawers.get(cat)!.add(id)
    }
  }
  for (const [cat, set] of catDrawers) {
    if (set.size < 3) continue
    const rows = [...set].map((id) => parseDrawerId(id).row)
    const cols = [...set].map((id) => parseDrawerId(id).col)
    const span = Math.max(...rows) - Math.min(...rows) + (Math.max(...cols) - Math.min(...cols))
    if (span >= 6) {
      soft.push({
        level: 'soft',
        rule: '同类相聚',
        message: `${cat} 分布过散(横跨 ${span} 格距),建议向相邻抽屉收拢`,
        drawers: [...set]
      })
    }
  }

  // 6. 高频居中(软):用量前 20% 的药应在中间几层
  const sorted = [...herbs].sort((a, b) => b.frequency - a.frequency)
  const topN = Math.max(1, Math.round(sorted.length * 0.2))
  const top = new Set(sorted.slice(0, topN).map((h) => h.id))
  const offenders: string[] = []
  for (const [id, arr] of Object.entries(layout)) {
    const row = parseDrawerId(id).row
    for (const hid of arr) {
      if (!hid || !top.has(hid) || isMiddleRow(spec, row)) continue
      const h = byId.get(hid)
      // 质重药只能在底两层,不适用高频居中
      if (h?.weight === 'heavy') continue
      offenders.push(hid)
    }
  }
  if (offenders.length) {
    soft.push({
      level: 'soft',
      rule: '高频居中',
      message: `${offenders.length} 味高频药材(如 ${offenders
        .slice(0, 5)
        .map((id) => byId.get(id)?.name)
        .join('、')})不在中间几层,抓药费腰费手`,
      herbIds: offenders
    })
  }

  const placed = new Set(Object.values(layout).flat().filter(Boolean) as string[])
  const unplaced = herbs.map((h) => h.id).filter((id) => !placed.has(id))
  const capacity = spec.rows * spec.cols * spec.cells

  return { hard, soft, capacity, placed: placed.size, unplaced }
}

// ── 拖拽即时校验(只看受影响区域)──────────────────────────
export interface MoveCheck {
  target: CellLoc
  /** 目标格原有的药(交换时) */
  displaced?: { herbId: string; from: CellLoc }
}

/**
 * 模拟把 herbId 放到 target 后,返回该 herb(及被挤走的 herb)涉及的硬规则问题。
 * 用于拖动悬停时的即时提示,不全量扫描。
 */
export function previewMove(
  herbs: Herb[],
  spec: CabinetSpec,
  layout: Layout,
  herbId: string,
  target: CellLoc
): RuleIssue[] {
  const issues: RuleIssue[] = []
  const byId = new Map(herbs.map((h) => [h.id, h]))
  const byName = new Map(herbs.map((h) => [h.name, h]))
  const herb = byId.get(herbId)
  if (!herb) return issues
  const targetRow = parseDrawerId(target.drawerId).row
  const bottom = new Set(bottomTwoRows(spec))

  const checkHerbAt = (h: Herb, loc: CellLoc, row: number): void => {
    // 质地
    if (h.weight === 'heavy' && !bottom.has(row)) {
      issues.push({
        level: 'hard',
        rule: '质重下沉',
        message: `${h.name} 质重,只能放最下面两层`,
        drawers: [loc.drawerId],
        herbIds: [h.id]
      })
    }
    if (h.weight === 'light' && row === spec.rows - 1) {
      issues.push({
        level: 'hard',
        rule: '质轻不上底',
        message: `${h.name} 质轻,不能放最下层`,
        drawers: [loc.drawerId],
        herbIds: [h.id]
      })
    }
    // 同抽屉 + 相邻抽屉的药
    const around = new Map<string, string>() // name -> drawerId
    for (const nid of [loc.drawerId, ...neighborDrawers(spec, loc.drawerId)]) {
      for (const xid of layout[nid] ?? []) {
        if (!xid || xid === h.id) continue
        const x = byId.get(xid)
        if (x) around.set(x.name, nid)
      }
    }
    for (const [name, nid] of around) {
      const src = tabooSource(h.name, name)
      if (src) {
        issues.push({
          level: 'hard',
          rule: '十八反十九畏',
          message: `${h.name} 与 ${name} 相犯(${src})${nid === loc.drawerId ? ',不可同抽屉' : ',抽屉相邻'}`,
          drawers: [loc.drawerId, nid],
          herbIds: [h.id, byName.get(name)!.id]
        })
      }
      if (isConfusable(h.name, name)) {
        issues.push({
          level: 'hard',
          rule: '易混名隔离',
          message: `${h.name} 与 ${name} 名字仅差一字,相邻易抓错`,
          drawers: [loc.drawerId, nid],
          herbIds: [h.id, byName.get(name)!.id]
        })
      }
    }
  }

  checkHerbAt(herb, target, targetRow)

  // 交换场景:被挤走的药回到来源格,也检查一遍
  const occupantId = layout[target.drawerId]?.[target.cell] ?? null
  if (occupantId && occupantId !== herbId) {
    const srcLoc = locateAll(layout).get(herbId)
    if (srcLoc) {
      const occupant = herbs.find((h) => h.id === occupantId)!
      checkHerbAt(occupant, srcLoc, parseDrawerId(srcLoc.drawerId).row)
    }
  }
  return issues
}

export { drawerId, cellsAdjacent }
