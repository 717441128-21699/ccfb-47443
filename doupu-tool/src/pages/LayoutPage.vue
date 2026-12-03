<script setup lang="ts">
import { computed, ref } from 'vue'
import { store } from '../store'
import type { DragSource, WeightClass } from '../types'
import CabinetSvg from '../components/CabinetSvg.vue'
import PrintLabels from '../components/PrintLabels.vue'

const spec = store.activeCabinet
const layout = store.activeLayout
const report = store.report
const unplacedHerbs = store.unplacedHerbs

const autoMsg = ref('')
function runAuto() {
  const unplaced = store.runAutoLayout()
  autoMsg.value = unplaced.length
    ? `自动排布完成,${unplaced.length} 味因容量或硬规矩未能入柜(见药盘)`
    : '自动排布完成,全部药材已入柜'
}
function confirmClear() {
  if (window.confirm('清空当前药柜斗谱?药材回到药盘')) store.clearLayout()
}

const hardDrawerIds = computed(() => {
  const s = new Set<string>()
  for (const iss of report.value.hard) for (const d of iss.drawers ?? []) s.add(d)
  return s
})

function onDrop(source: DragSource, drawer: string, cell: number) {
  store.moveHerb(source, drawer, cell)
}

// ── 药盘 ─────────────────────────────────────────────────
const trayKw = ref('')
const trayCats = computed(() => [...new Set(unplacedHerbs.value.map((h) => h.category))])
const trayCat = ref('')
const trayList = computed(() =>
  unplacedHerbs.value.filter((h) => {
    if (trayCat.value && h.category !== trayCat.value) return false
    if (trayKw.value && !h.name.includes(trayKw.value)) return false
    return true
  })
)
const weightName: Record<WeightClass, string> = { heavy: '重', normal: '普通', light: '轻' }

function trayDragStart(h: { id: string }, ev: DragEvent) {
  const source: DragSource = { type: 'tray', herbId: h.id }
  ev.dataTransfer?.setData('application/json', JSON.stringify(source))
  ev.dataTransfer && (ev.dataTransfer.effectAllowed = 'move')
}

const showPrint = ref(false)
const issueFilter = ref<'all' | 'hard' | 'soft'>('all')
const shownIssues = computed(() => {
  if (issueFilter.value === 'hard') return report.value.hard
  if (issueFilter.value === 'soft') return report.value.soft
  return [...report.value.hard, ...report.value.soft]
})
</script>

<template>
  <section class="panel no-print">
    <div class="toolbar">
      <label>当前药柜:
        <select data-test="cabinet-select" :value="store.state.activeCabinetId" @change="store.selectCabinet(($event.target as HTMLSelectElement).value)">
          <option v-for="c in store.state.cabinets" :key="c.id" :value="c.id">
            {{ c.name }}({{ c.rows }}行×{{ c.cols }}列×{{ c.cells }}格)
          </option>
        </select>
      </label>
      <button class="btn" data-test="btn-auto" @click="runAuto">⚙ 自动排斗谱</button>
      <button class="btn ghost" data-test="btn-clear" @click="confirmClear">清空</button>
      <button class="btn ghost" data-test="btn-print" @click="showPrint = true">打印抽屉标签</button>
      <span style="flex:1"></span>
      <span data-test="stat" class="muted">
        入柜 {{ report.placed }}/{{ store.state.herbs.length }} 味 ·
        药格 {{ report.capacity }} ·
        <span :class="report.hard.length ? 'badge-hard' : 'badge-ok'">硬规矩 {{ report.hard.length }} 处</span> ·
        <span :class="report.soft.length ? 'badge-soft' : 'badge-ok'">软讲究 {{ report.soft.length }} 处</span>
      </span>
    </div>
    <div v-if="autoMsg" class="muted" style="margin-top:8px">{{ autoMsg }}</div>
    <p class="muted" style="margin: 8px 0 0">
      操作:从下方药盘或柜中<b>拖动</b>药名到目标格;柜内拖到有药的格即交换。悬停目标格即时显示规矩提示。
      双击柜中药名可退回药盘。红色描边抽屉存在硬规矩冲突。
    </p>
  </section>

  <div class="layout-grid">
    <div class="panel cabinet-panel">
      <h2>斗谱(行号自上而下,「底」为最下两层)</h2>
      <CabinetSvg :spec="spec" :hard-drawer-ids="hardDrawerIds" @drop="onDrop" @eject="store.removeFromLayout" />
      <div class="legend muted">
        格色:
        <span class="swatch normal"></span>普通
        <span class="swatch heavy"></span>质重
        <span class="swatch light"></span>质轻
        <span class="swatch hard"></span>硬规矩冲突描边
      </div>
    </div>

    <div class="side-col">
      <section class="panel">
        <h2>待安排药盘({{ unplacedHerbs.length }})</h2>
        <div class="toolbar" style="margin-bottom: 10px">
          <input v-model="trayKw" placeholder="搜药名" style="width: 110px" />
          <select v-model="trayCat" style="width: 120px">
            <option value="">全部功效类</option>
            <option v-for="c in trayCats" :key="c" :value="c">{{ c }}</option>
          </select>
        </div>
        <div class="tray">
          <div v-for="h in trayList" :key="h.id" class="tray-item" :class="h.weight"
            draggable="true" @dragstart="trayDragStart(h, $event)"
            :title="`${h.name}｜${h.category}｜${weightName[h.weight]}｜月${h.frequency}剂`">
            <span class="tray-name">{{ h.name }}</span>
            <span class="tray-meta">{{ h.frequency }}</span>
          </div>
          <div v-if="!trayList.length" class="muted" style="padding: 12px">全部入柜,无待安排药材</div>
        </div>
      </section>

      <section class="panel">
        <h2>规矩检查</h2>
        <div class="toolbar" style="margin-bottom: 10px">
          <button class="btn small" :class="issueFilter === 'all' ? '' : 'ghost'" @click="issueFilter = 'all'">全部 {{ report.hard.length + report.soft.length }}</button>
          <button class="btn small danger" :class="issueFilter === 'hard' ? '' : 'ghost'" @click="issueFilter = 'hard'">硬规矩 {{ report.hard.length }}</button>
          <button class="btn small" :class="issueFilter === 'soft' ? '' : 'ghost'" style="background: var(--soft)" @click="issueFilter = 'soft'">软讲究 {{ report.soft.length }}</button>
        </div>
        <div class="issue-box">
          <div v-if="!shownIssues.length" class="badge-ok" style="padding: 8px 0">✓ 当前筛选下没有问题</div>
          <div v-for="(iss, i) in shownIssues" :key="i" class="issue-card" :class="iss.level">
            <span class="rule">[{{ iss.rule }}]</span>{{ iss.message }}
          </div>
        </div>
      </section>
    </div>
  </div>

  <PrintLabels v-if="showPrint" :spec="spec" :layout="layout" @close="showPrint = false" />
</template>

<style scoped>
.layout-grid { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 16px; align-items: start; }
.side-col { display: flex; flex-direction: column; gap: 16px; }
.cabinet-panel { min-width: 0; }
.legend { margin-top: 10px; display: flex; gap: 10px; align-items: center; font-size: 12px; flex-wrap: wrap; }
.swatch { display: inline-block; width: 14px; height: 14px; border-radius: 3px; border: 1px solid var(--line); vertical-align: middle; margin-right: 3px; }
.swatch.normal { background: #f3ead9; }
.swatch.heavy { background: #e4e9ee; }
.swatch.light { background: #faf0c8; }
.swatch.hard { background: #fff; border-color: var(--hard); border-width: 2px; }
.tray { max-height: 300px; overflow: auto; border: 1px solid var(--line); border-radius: 8px; padding: 8px; display: flex; flex-wrap: wrap; gap: 6px; background: #fbf7ee; }
.tray-item {
  display: flex; flex-direction: column; align-items: center;
  min-width: 64px; padding: 5px 8px; border-radius: 6px;
  border: 1px solid var(--line); background: #f3ead9; cursor: grab; user-select: none;
}
.tray-item:active { cursor: grabbing; }
.tray-item.heavy { background: #e4e9ee; }
.tray-item.light { background: #faf0c8; }
.tray-name { font-size: 13px; font-weight: 600; }
.tray-meta { font-size: 10px; color: var(--ink-soft); }
.issue-box { max-height: 360px; overflow: auto; }
@media (max-width: 1100px) { .layout-grid { grid-template-columns: 1fr; } }
</style>
