<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { store } from '../store'
import type { CabinetSpec, DragSource, RuleIssue } from '../types'
import { previewMove } from '../engine/rules'
import { drawerId } from '../engine/geometry'

const props = defineProps<{
  spec: CabinetSpec
  hardDrawerIds: Set<string>
}>()

const emit = defineEmits<{
  (e: 'drop', source: DragSource, drawer: string, cell: number): void
  (e: 'eject', herbId: string): void
}>()

// 尺寸
const MARGIN_L = 34
const MARGIN_T = 26
const CELL_W = 92
const CELL_H = 46
const GAP = 6
const drawerW = computed(() => props.spec.cells * CELL_W)
const drawerH = CELL_H
const width = computed(() => MARGIN_L + props.spec.cols * drawerW.value + (props.spec.cols - 1) * GAP + 10)
const height = computed(() => MARGIN_T + props.spec.rows * drawerH + (props.spec.rows - 1) * GAP + 10)

function pos(r: number, c: number) {
  return {
    x: MARGIN_L + c * (drawerW.value + GAP),
    y: MARGIN_T + r * (drawerH + GAP)
  }
}

const bottomRows = computed(() => {
  const s = new Set<number>()
  s.add(props.spec.rows - 1)
  if (props.spec.rows >= 2) s.add(props.spec.rows - 2)
  return s
})

// ── 拖拽悬停状态 ─────────────────────────────────────────
const hover = reactive<{ drawer: string; cell: number; issues: RuleIssue[] }>({
  drawer: '',
  cell: -1,
  issues: []
})
// 模块级拖拽来源:闭包 ref 在部分合成事件场景下会读到旧值,用模块变量兜底
let currentDrag: DragSource | null = null
const dragSource = ref<DragSource | null>(null)

function resetHover() {
  hover.drawer = ''
  hover.cell = -1
  hover.issues = []
}

function onCellDragEnter(drawer: string, cell: number, ev: DragEvent) {
  ev.preventDefault()
  ev.stopPropagation()
  const source = currentDrag ?? dragSource.value
  if (!source) return
  const issues = previewMove(
    store.state.herbs,
    props.spec,
    store.activeLayout.value,
    source.herbId,
    { drawerId: drawer, cell }
  )
  Object.assign(hover, { drawer, cell, issues })
}
function onCellDragOver(ev: DragEvent) {
  ev.preventDefault()
  ev.dataTransfer && (ev.dataTransfer.dropEffect = 'move')
}
function onCellDragLeave() {
  resetHover()
}
function onCellDrop(drawer: string, cell: number, ev: DragEvent) {
  ev.preventDefault()
  ev.stopPropagation()
  const source = currentDrag ?? dragSource.value
  if (source) emit('drop', source, drawer, cell)
  currentDrag = null
  dragSource.value = null
  resetHover()
}
function onCellDragStart(source: DragSource, ev: DragEvent) {
  currentDrag = source
  dragSource.value = source
  resetHover()
  ev.dataTransfer?.setData('application/json', JSON.stringify(source))
  ev.dataTransfer && (ev.dataTransfer.effectAllowed = 'move')
}
// 拖起后若未落在任何格子(松手在柜外),由 document 的 dragend 兜底清理
function onDocDragEnd() {
  currentDrag = null
  dragSource.value = null
  resetHover()
}
onMounted(() => document.addEventListener('dragend', onDocDragEnd))
onBeforeUnmount(() => document.removeEventListener('dragend', onDocDragEnd))

function herbAt(drawer: string, cell: number) {
  const id = store.activeLayout.value[drawer]?.[cell]
  return id ? store.herbMap.value.get(id) : undefined
}

function truncate(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1) + '…' : s
}
</script>

<template>
  <div class="cabinet-wrap">
    <svg :viewBox="`0 0 ${width} ${height}`" class="cabinet-svg">
      <!-- 层号 -->
      <g v-for="r in spec.rows" :key="'r' + r">
        <text :x="MARGIN_L - 10" :y="pos(r - 1, 0).y + CELL_H / 2 + 4"
          class="row-label" text-anchor="end">{{ r }}</text>
        <text v-if="bottomRows.has(r - 1)" :x="4" :y="pos(r - 1, 0).y + CELL_H / 2 + 4"
          class="zone-label heavy-zone">底</text>
      </g>

      <!-- 抽屉 -->
      <g v-for="r in spec.rows" :key="'d' + r">
        <g v-for="c in spec.cols" :key="drawerId(r - 1, c - 1)">
          <template v-for="k in spec.cells" :key="k">
            <!-- 单元格 -->
            <g
              :transform="`translate(${pos(r - 1, c - 1).x + (k - 1) * CELL_W}, ${pos(r - 1, c - 1).y})`"
              class="cell-g"
              :class="{
                'hover-ok': hover && hover.drawer === drawerId(r - 1, c - 1) && hover.cell === k - 1 && hover.issues.length === 0,
                'hover-bad': hover && hover.drawer === drawerId(r - 1, c - 1) && hover.cell === k - 1 && hover.issues.length > 0
              }"
              @dragenter="onCellDragEnter(drawerId(r - 1, c - 1), k - 1, $event)"
              @dragover="onCellDragOver"
              @dragleave="onCellDragLeave"
              @drop="onCellDrop(drawerId(r - 1, c - 1), k - 1, $event)"
            >
              <rect :width="CELL_W" :height="CELL_H" rx="4"
                :class="[
                  'cell-rect',
                  herbAt(drawerId(r - 1, c - 1), k - 1)?.weight ?? 'empty',
                  { 'hard-drawer': hardDrawerIds.has(drawerId(r - 1, c - 1)) }
                ]" />
              <!-- 抽屉外框只画一次(k===1 时画整屉) -->
              <rect v-if="k === 1" :width="drawerW" :height="drawerH" rx="5"
                class="drawer-frame"
                :class="{ 'frame-hard': hardDrawerIds.has(drawerId(r - 1, c - 1)) }"
                fill="none" />
              <line v-if="k > 1" :x1="0" :y1="4" :x2="0" :y2="CELL_H - 4" class="cell-divider" />
              <text v-if="herbAt(drawerId(r - 1, c - 1), k - 1)"
                :x="CELL_W / 2" :y="CELL_H / 2 + 5"
                class="herb-text"
                text-anchor="middle"
                :draggable="true"
                @dragstart="onCellDragStart({ type: 'cell', drawerId: drawerId(r - 1, c - 1), cellIndex: k - 1, herbId: herbAt(drawerId(r - 1, c - 1), k - 1)!.id }, $event)"
                @dblclick="emit('eject', herbAt(drawerId(r - 1, c - 1), k - 1)!.id)"
              >{{ truncate(herbAt(drawerId(r - 1, c - 1), k - 1)!.name, CELL_W > 80 ? 5 : 4) }}</text>
            </g>
          </template>
          <!-- 抽屉编号 -->
          <text :x="pos(r - 1, c - 1).x + 4" :y="pos(r - 1, c - 1).y + 12"
            class="drawer-no">{{ drawerId(r - 1, c - 1) }}</text>
        </g>
      </g>
    </svg>

    <!-- 悬停规则提示 -->
    <div v-if="hover && hover.cell >= 0" class="hover-tip"
      :class="{ bad: hover.issues.length > 0 }">
      <template v-if="hover.issues.length === 0">
        ✓ 此格不违反硬规矩
      </template>
      <template v-else>
        <div v-for="(iss, i) in hover.issues" :key="i" class="tip-line">
          <span class="badge-hard">{{ iss.rule }}</span> {{ iss.message }}
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.cabinet-wrap { position: relative; overflow: auto; border: 1px solid var(--line); border-radius: 10px; background: #fbf7ee; padding: 8px; }
.cabinet-svg { width: 100%; min-width: 600px; height: auto; display: block; }
.cell-g { cursor: pointer; }
.cell-rect { stroke: #c9bba3; stroke-width: 1; }
.cell-rect.empty { fill: #fffdf7; }
.cell-rect.normal { fill: #f3ead9; }
.cell-rect.heavy { fill: #e4e9ee; }
.cell-rect.light { fill: #faf0c8; }
.cell-rect.hard-drawer { stroke: var(--hard); stroke-width: 1.4; }
.drawer-frame { stroke: #8a7455; stroke-width: 1.6; }
.drawer-frame.frame-hard { stroke: var(--hard); stroke-width: 2.4; }
.cell-divider { stroke: #b8a88c; stroke-width: 1; stroke-dasharray: 3 3; }
.herb-text { font-size: 13px; fill: var(--ink); font-weight: 600; cursor: grab; user-select: none; }
.herb-text:active { cursor: grabbing; }
.row-label { font-size: 11px; fill: var(--ink-soft); }
.zone-label { font-size: 10px; fill: var(--heavy); font-weight: 700; }
.drawer-no { font-size: 8.5px; fill: #a8957a; pointer-events: none; }
.cell-g.hover-ok .cell-rect { stroke: var(--ok); stroke-width: 2.4; }
.cell-g.hover-bad .cell-rect { stroke: var(--hard); stroke-width: 2.8; fill: var(--hard-bg); }
.hover-tip {
  position: sticky;
  left: 8px;
  margin-top: 8px;
  background: #fff;
  border: 1px solid var(--ok);
  border-radius: 8px;
  padding: 8px 12px;
  font-size: 12.5px;
  box-shadow: var(--shadow);
  max-width: 560px;
}
.hover-tip.bad { border-color: var(--hard); background: var(--hard-bg); }
.tip-line { margin: 3px 0; }
</style>
