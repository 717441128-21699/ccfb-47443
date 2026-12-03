import { DEFAULT_HERBS } from '../src/data/herbs'
import { DEFAULT_CABINETS } from '../src/data/rules'
import { autoLayout } from '../src/engine/autoLayout'

for (const spec of DEFAULT_CABINETS) {
  const t0 = performance.now()
  const r = autoLayout(DEFAULT_HERBS, spec)
  const t1 = performance.now()
  console.log(`${spec.name}: ${(t1 - t0).toFixed(0)} ms,未入柜 ${r.unplaced.length}`)
}
