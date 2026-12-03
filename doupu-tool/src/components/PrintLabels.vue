<script setup lang="ts">
import { computed } from 'vue'
import { store } from '../store'
import type { CabinetSpec, Layout } from '../types'
import { allDrawerIds, parseDrawerId } from '../engine/geometry'

const props = defineProps<{ spec: CabinetSpec; layout: Layout }>()
defineEmits<{ (e: 'close'): void }>()

const labels = computed(() =>
  allDrawerIds(props.spec).map((did) => {
    const { row, col } = parseDrawerId(did)
    const herbs = (props.layout[did] ?? [])
      .filter((x): x is string => !!x)
      .map((id) => store.herbMap.value.get(id))
      .filter((h): h is NonNullable<typeof h> => !!h)
    return { did, row: row + 1, col: col + 1, herbs, empty: herbs.length === 0 }
  })
)

const nonEmpty = computed(() => labels.value.filter((l) => !l.empty).length)
const hideEmpty = computed({
  get: () => (localStorage.getItem('doupu.print.hideEmpty') ?? '1') === '1',
  set: (v: boolean) => localStorage.setItem('doupu.print.hideEmpty', v ? '1' : '0')
})
const printList = computed(() => (hideEmpty.value ? labels.value.filter((l) => !l.empty) : labels.value))

function doPrint() {
  window.print()
}
</script>

<template>
  <div class="print-mask no-print" @click.self="$emit('close')">
    <div class="print-dialog">
      <div class="toolbar" style="margin-bottom: 12px">
        <h2 style="margin: 0; flex: 1">抽屉面标签({{ nonEmpty }} 个有药抽屉)</h2>
        <label class="muted"><input type="checkbox" v-model="hideEmpty" /> 隐藏空抽屉</label>
        <button class="btn" data-test="btn-do-print" @click="doPrint">打印 / 另存 PDF</button>
        <button class="btn ghost" data-test="btn-print-close" @click="$emit('close')">关闭</button>
      </div>
      <div class="print-scroll">
        <div class="print-area">
          <div v-for="l in printList" :key="l.did" class="label" :class="{ empty: l.empty }">
            <div class="label-head">
              <span class="label-no">{{ l.row }}-{{ l.col }}</span>
              <span class="label-cab">{{ spec.name }}</span>
            </div>
            <div class="label-herbs">
              <div v-for="h in l.herbs" :key="h.id" class="label-herb">
                <span class="label-name">{{ h.name }}</span>
                <span class="label-alias">{{ h.alias.slice(0, 2).join('·') }}</span>
              </div>
              <div v-if="l.empty" class="label-herb muted">（空格）</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.print-mask {
  position: fixed; inset: 0; background: rgba(40, 30, 18, 0.45);
  display: flex; align-items: center; justify-content: center; z-index: 50;
}
.print-dialog {
  background: var(--panel); border-radius: 12px; width: min(960px, 94vw);
  max-height: 92vh; display: flex; flex-direction: column; padding: 18px;
  box-shadow: 0 10px 40px rgba(0, 0, 0, 0.3);
}
.print-scroll { overflow: auto; border: 1px solid var(--line); border-radius: 8px; padding: 14px; background: #fff; }
.print-area { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.label {
  border: 2px solid #3a2f23; border-radius: 6px; padding: 8px 10px;
  break-inside: avoid; min-height: 86px; background: #fff;
}
.label.empty { border-style: dashed; opacity: 0.55; }
.label-head { display: flex; justify-content: space-between; border-bottom: 1px dashed #999; padding-bottom: 4px; margin-bottom: 6px; }
.label-no { font-weight: 700; font-size: 15px; color: #6b4423; }
.label-cab { font-size: 11px; color: #888; }
.label-herbs { display: flex; flex-direction: column; gap: 3px; }
.label-herb { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
.label-name { font-size: 15px; font-weight: 600; }
.label-alias { font-size: 10.5px; color: #999; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

@media print {
  .print-mask { position: static; background: #fff; }
  .print-dialog { width: 100%; max-height: none; box-shadow: none; padding: 0; }
  .print-scroll { border: none; padding: 0; overflow: visible; }
  .print-area { grid-template-columns: repeat(3, 1fr); gap: 8px; }
}
</style>
