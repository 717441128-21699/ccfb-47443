/* 引擎自检:三种柜子上跑自动排布,统计硬/软规则违例并做针对性断言 */
import { DEFAULT_HERBS } from '../src/data/herbs'
import { DEFAULT_CABINETS, TABOO_PAIRS, CONFUSABLE_EXTRA } from '../src/data/rules'
import { autoLayout } from '../src/engine/autoLayout'
import { isConfusable, tabooSource, validateLayout } from '../src/engine/rules'
import { isAdjacentDrawer, parseDrawerId, bottomTwoRows, isMiddleRow } from '../src/engine/geometry'
import type { Layout } from '../src/types'

console.log(`药材总数:${DEFAULT_HERBS.length}`)
const heavy = DEFAULT_HERBS.filter((h) => h.weight === 'heavy')
console.log(`质重 ${heavy.length} 味、质轻 ${DEFAULT_HERBS.filter((h) => h.weight === 'light').length} 味、禁忌对 ${TABOO_PAIRS.length} 对`)

function locOf(layout: Layout, herbId: string) {
  for (const [did, arr] of Object.entries(layout)) {
    const cell = arr.indexOf(herbId)
    if (cell >= 0) return { did, cell }
  }
  return null
}

let failures = 0
const assert = (cond: boolean, msg: string) => {
  if (!cond) {
    failures++
    console.log('  ✗ 断言失败:' + msg)
  }
}

for (const spec of DEFAULT_CABINETS) {
  const cap = spec.rows * spec.cols * spec.cells
  const { layout, unplaced } = autoLayout(DEFAULT_HERBS, spec)
  const report = validateLayout(DEFAULT_HERBS, spec, layout)
  console.log('\n────────────────────────────────────')
  console.log(`${spec.name} ${spec.rows}行×${spec.cols}列×${spec.cells}格,容量 ${cap}`)
  console.log(`未入柜:${unplaced.length} / 硬规矩:${report.hard.length} / 软讲究:${report.soft.length}`)
  const byRule: Record<string, number> = {}
  for (const i of report.hard) byRule[i.rule] = (byRule[i.rule] ?? 0) + 1
  if (report.hard.length) console.log('  硬规矩分类:' + Object.entries(byRule).map(([k, v]) => `${k}×${v}`).join(' / '))

  const placed = new Set(Object.values(layout).flat().filter(Boolean) as string[])
  const nameToId = new Map(DEFAULT_HERBS.map((h) => [h.name, h.id]))
  const bottom = new Set(bottomTwoRows(spec))

  // 断言 1:所有入柜的禁忌药对不同抽屉、不相邻
  let tabooChecked = 0
  for (const p of TABOO_PAIRS) {
    const la = locOf(layout, nameToId.get(p.a)!)
    const lb = locOf(layout, nameToId.get(p.b)!)
    if (!la || !lb) continue
    tabooChecked++
    assert(la.did !== lb.did, `禁忌 ${p.a}/${p.b} 同抽屉`)
    assert(!isAdjacentDrawer(spec, la.did, lb.did), `禁忌 ${p.a}/${p.b} 抽屉相邻`)
  }
  console.log(`  禁忌对(入柜部分)核对:${tabooChecked} 对`)

  // 断言 2:入柜易混对不相邻
  let confChecked = 0
  const names = DEFAULT_HERBS.map((h) => h.name)
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      if (!isConfusable(names[i], names[j])) continue
      const la = locOf(layout, nameToId.get(names[i])!)
      const lb = locOf(layout, nameToId.get(names[j])!)
      if (!la || !lb) continue
      confChecked++
      assert(la.did !== lb.did && !isAdjacentDrawer(spec, la.did, lb.did), `易混 ${names[i]}/${names[j]} 相邻`)
    }
  }
  for (const [a, b] of CONFUSABLE_EXTRA) {
    const la = locOf(layout, nameToId.get(a)!)
    const lb = locOf(layout, nameToId.get(b)!)
    if (la && lb) assert(la.did !== lb.did && !isAdjacentDrawer(spec, la.did, lb.did), `补充易混 ${a}/${b} 相邻`)
  }
  console.log(`  易混对(入柜部分)核对:${confChecked} 对`)

  // 断言 3:质重全在底两层、质轻不在最底层
  let badHeavy = 0
  let badLight = 0
  for (const [did, arr] of Object.entries(layout)) {
    const row = parseDrawerId(did).row
    for (const hid of arr) {
      if (!hid) continue
      const h = DEFAULT_HERBS.find((x) => x.id === hid)!
      if (h.weight === 'heavy' && !bottom.has(row)) badHeavy++
      if (h.weight === 'light' && row === spec.rows - 1) badLight++
    }
  }
  assert(badHeavy === 0, `质重越界 ${badHeavy} 味`)
  assert(badLight === 0, `质轻落底 ${badLight} 味`)

  // 断言 4:高频前 20%(非质重)在中间层的比例
  const topN = Math.round(DEFAULT_HERBS.length * 0.2)
  const top = [...DEFAULT_HERBS].sort((a, b) => b.frequency - a.frequency).slice(0, topN)
  let inMid = 0
  let counted = 0
  for (const h of top) {
    if (h.weight === 'heavy' || !placed.has(h.id)) continue
    counted++
    const loc = locOf(layout, h.id)!
    if (isMiddleRow(spec, parseDrawerId(loc.did).row)) inMid++
  }
  const ratio = counted ? Math.round((inMid / counted) * 100) : 100
  console.log(`  高频药居中率:${inMid}/${counted} = ${ratio}%`)
  // 容量充足的柜子要求 80% 以上;容量不足时药材被挤出,放宽到 60%
  const threshold = cap >= DEFAULT_HERBS.length ? 80 : 60
  assert(ratio >= threshold, `高频居中率仅 ${ratio}%(阈值 ${threshold}%)`)

  // 断言 5:容量足够时全部入柜
  if (cap >= DEFAULT_HERBS.length) assert(unplaced.length === 0, '容量足够却有未入柜药材')
}

console.log(failures ? `\n❌ ${failures} 条断言失败` : '\n✅ 全部断言通过')
process.exit(failures ? 1 : 0)
