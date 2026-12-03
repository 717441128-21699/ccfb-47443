<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { store } from '../store'
import type { Herb, WeightClass } from '../types'

const keyword = ref('')
const catFilter = ref('')
const weightFilter = ref('')
const showForm = ref(false)

const categories = computed(() => [...new Set(store.state.herbs.map((h) => h.category))].sort())

const filtered = computed(() => {
  const kw = keyword.value.trim()
  return store.state.herbs.filter((h) => {
    if (catFilter.value && h.category !== catFilter.value) return false
    if (weightFilter.value && h.weight !== weightFilter.value) return false
    if (!kw) return true
    return h.name.includes(kw) || h.alias.some((a) => a.includes(kw))
  })
})

const weightName: Record<WeightClass, string> = { heavy: '质重', normal: '普通', light: '质轻' }

const blank = (): Herb => ({ id: '', name: '', alias: [], category: '解表药', weight: 'normal', frequency: 100 })
const form = reactive<Herb & { aliasText: string }>({ ...blank(), aliasText: '' })

function startAdd() {
  Object.assign(form, blank(), { aliasText: '' })
  showForm.value = true
}
function startEdit(h: Herb) {
  Object.assign(form, h, { aliasText: h.alias.join('、') })
  showForm.value = true
}
function save() {
  if (!form.name.trim()) return
  const data: Herb = {
    id: form.id,
    name: form.name.trim(),
    alias: form.aliasText.split(/[、,，;；\/]/).map((s) => s.trim()).filter(Boolean),
    category: form.category,
    weight: form.weight,
    frequency: Number(form.frequency) || 0
  }
  store.upsertHerb(data)
  showForm.value = false
}

function confirmDelete(h: Herb) {
  if (window.confirm(`删除 ${h.name}?斗谱中该药也会清空`)) store.deleteHerb(h.id)
}
function confirmReset() {
  if (window.confirm('恢复内置示例药材?自定义修改将丢失')) store.resetHerbs()
}

function download(filename: string, text: string, mime = 'text/plain') {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

const csvInput = ref<HTMLInputElement | null>(null)
const jsonInput = ref<HTMLInputElement | null>(null)
const importMsg = ref('')

function readFile(el: HTMLInputElement, cb: (text: string) => void) {
  const file = el.files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    cb(String(reader.result ?? ''))
    el.value = ''
  }
  reader.readAsText(file)
}
function onCsv(e: Event) {
  readFile(e.target as HTMLInputElement, (text) => {
    const r = store.importCsv(text)
    importMsg.value = `导入 ${r.added} 味,重名跳过 ${r.skipped.length} 味${r.skipped.length ? ':' + r.skipped.join('、') : ''}`
  })
}
function onJson(e: Event) {
  readFile(e.target as HTMLInputElement, (text) => {
    try {
      store.importJson(text)
      importMsg.value = '工程数据(JSON)已导入'
    } catch {
      importMsg.value = 'JSON 格式有误,导入失败'
    }
  })
}
</script>

<template>
  <section class="panel">
    <h2>药材清单(共 {{ store.state.herbs.length }} 味,当前筛选 {{ filtered.length }} 味)</h2>
    <div class="toolbar" style="margin-bottom: 14px">
      <input v-model="keyword" placeholder="搜正名 / 别名" style="width: 200px" />
      <select v-model="catFilter">
        <option value="">全部功效类</option>
        <option v-for="c in categories" :key="c" :value="c">{{ c }}</option>
      </select>
      <select v-model="weightFilter">
        <option value="">全部质地</option>
        <option value="heavy">质重(矿石贝壳)</option>
        <option value="normal">普通</option>
        <option value="light">质轻(花叶)</option>
      </select>
      <span style="flex: 1"></span>
      <button class="btn" @click="startAdd">+ 新增药材</button>
      <button class="btn ghost" @click="download('药材清单.csv', store.exportCsv(), 'text/csv')">导出 CSV</button>
      <button class="btn ghost" @click="csvInput?.click()">导入 CSV</button>
      <button class="btn ghost" @click="download('斗谱工程.json', store.exportJson(), 'application/json')">导出工程</button>
      <button class="btn ghost" @click="jsonInput?.click()">导入工程</button>
      <button class="btn ghost danger" @click="confirmReset">恢复示例</button>
      <input ref="csvInput" type="file" accept=".csv,text/csv" hidden @change="onCsv" />
      <input ref="jsonInput" type="file" accept=".json,application/json" hidden @change="onJson" />
    </div>
    <div v-if="importMsg" class="muted" style="margin-bottom: 8px">{{ importMsg }}</div>

    <div class="scrollbox">
      <table class="grid" data-test="herb-table">
        <thead>
          <tr>
            <th style="width: 110px">正名</th>
            <th>别名</th>
            <th style="width: 120px">功效类</th>
            <th style="width: 90px">质地</th>
            <th style="width: 110px">月频次(剂)</th>
            <th style="width: 130px">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="h in filtered" :key="h.id">
            <td><strong>{{ h.name }}</strong></td>
            <td class="muted">{{ h.alias.join('、') || '—' }}</td>
            <td><span class="tag cat">{{ h.category }}</span></td>
            <td><span class="tag" :class="h.weight">{{ weightName[h.weight] }}</span></td>
            <td>{{ h.frequency }}</td>
            <td>
              <button class="btn ghost small" @click="startEdit(h)">编辑</button>
              <button class="btn danger small" @click="confirmDelete(h)">删除</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>

  <section v-if="showForm" class="panel">
    <h2>{{ form.id ? '编辑药材' : '新增药材' }}</h2>
    <div class="form-grid">
      <label>正名<input v-model="form.name" placeholder="如:金银花" /></label>
      <label>别名(顿号分隔)<input v-model="form.aliasText" placeholder="如:双花、忍冬花" /></label>
      <label>功效类
        <input v-model="form.category" list="cat-list" />
        <datalist id="cat-list">
          <option v-for="c in categories" :key="c" :value="c" />
        </datalist>
      </label>
      <label>质地
        <select v-model="form.weight">
          <option value="heavy">质重(矿石贝壳,限底两层)</option>
          <option value="normal">普通</option>
          <option value="light">质轻(花叶,不上最底层)</option>
        </select>
      </label>
      <label>月频次(剂/月)<input v-model.number="form.frequency" type="number" min="0" /></label>
    </div>
    <div class="toolbar" style="margin-top: 14px">
      <button class="btn" @click="save">保存</button>
      <button class="btn ghost" @click="showForm = false">取消</button>
    </div>
  </section>

  <section class="panel">
    <h2>CSV 导入格式</h2>
    <p class="muted" style="line-height: 1.8">
      表头:<code>正名,别名,功效类,质地,频次</code>;别名用顿号分隔;质地填 <code>重 / 轻 / 普通</code>。
      与现有正名重名的行会跳过。示例:<br />
      <code>银柴胡,银胡、山菜根,清热药,普通,500</code>
    </p>
  </section>
</template>
