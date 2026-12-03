<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { store } from '../store'
import type { CabinetSpec } from '../types'

const herbCount = computed(() => store.state.herbs.length)

const editing = ref<CabinetSpec | null>(null)
const showForm = ref(false)
const form = reactive({ id: '', name: '', rows: 10, cols: 12, cells: 3 })
const err = ref('')

function startAdd() {
  editing.value = null
  showForm.value = true
  Object.assign(form, { id: '', name: '自定义药柜', rows: 10, cols: 12, cells: 3 })
  err.value = ''
}
function startEdit(c: CabinetSpec) {
  editing.value = c
  showForm.value = true
  Object.assign(form, c)
  err.value = ''
}
const capacity = computed(() => form.rows * form.cols * form.cells)

function save() {
  err.value = ''
  if (form.rows < 4 || form.rows > 20 || form.cols < 4 || form.cols > 24) {
    err.value = '行数需在 4–20、列数需在 4–24 之间'
    return
  }
  if (![2, 3, 4].includes(form.cells)) {
    err.value = '每个抽屉只能分 2、3、4 格'
    return
  }
  if (capacity.value < herbCount.value) {
    err.value = `总格子 ${capacity.value} 少于药材 ${herbCount.value} 味,装不下`
    return
  }
  const id = store.saveCabinet({
    id: form.id || undefined,
    name: form.name || '未命名药柜',
    rows: form.rows,
    cols: form.cols,
    cells: form.cells
  })
  store.selectCabinet(id)
  editing.value = null
  showForm.value = false
}

function confirmDelete(c: CabinetSpec) {
  if (window.confirm(`删除药柜「${c.name}」?其斗谱一并删除`)) store.deleteCabinet(c.id)
}
</script>

<template>
  <section class="panel">
    <h2>药柜规格(药材 {{ herbCount }} 味)</h2>
    <table class="grid" data-test="cabinet-table">
      <thead>
        <tr>
          <th>名称</th>
          <th>行数(层)</th>
          <th>列数</th>
          <th>抽屉分格</th>
          <th>抽屉数</th>
          <th>总药格</th>
          <th style="width: 230px">操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="c in store.state.cabinets" :key="c.id"
          :style="c.id === store.state.activeCabinetId ? 'background:#f3e8d8' : ''">
          <td>
            <strong>{{ c.name }}</strong>
            <span v-if="c.preset" class="muted">(内置)</span>
            <span v-if="c.id === store.state.activeCabinetId" class="tag cat" style="margin-left:6px">当前</span>
          </td>
          <td>{{ c.rows }}</td>
          <td>{{ c.cols }}</td>
          <td>{{ c.cells }} 格/抽屉</td>
          <td>{{ c.rows * c.cols }}</td>
          <td>
            {{ c.rows * c.cols * c.cells }}
            <span v-if="c.rows * c.cols * c.cells < herbCount" class="badge-hard">装不下</span>
          </td>
          <td>
            <button class="btn small" @click="store.selectCabinet(c.id)">选用</button>
            <button class="btn ghost small" @click="startEdit(c)">编辑</button>
            <button v-if="!c.preset" class="btn danger small" @click="confirmDelete(c)">删除</button>
          </td>
        </tr>
      </tbody>
    </table>
    <div class="toolbar" style="margin-top: 14px">
      <button class="btn" @click="startAdd">+ 新建药柜</button>
    </div>
  </section>

  <section v-if="showForm" class="panel">
    <h2>{{ editing ? '编辑药柜' : '新建药柜' }}</h2>
    <div class="form-grid">
      <label>名称<input v-model="form.name" /></label>
      <label>行数(纵向抽屉数,4–20)<input v-model.number="form.rows" type="number" min="4" max="20" /></label>
      <label>列数(横向抽屉数,4–24)<input v-model.number="form.cols" type="number" min="4" max="24" /></label>
      <label>每抽屉分格
        <select v-model.number="form.cells">
          <option :value="2">2 格</option>
          <option :value="3">3 格</option>
          <option :value="4">4 格</option>
        </select>
      </label>
    </div>
    <p class="muted" style="margin: 12px 0">
      共 {{ form.rows * form.cols }} 个抽屉 × {{ form.cells }} 格 = <strong>{{ capacity }}</strong> 个药格
      <template v-if="capacity < herbCount"><span class="badge-hard">(少于 {{ herbCount }} 味药材)</span></template>
      <template v-else><span class="badge-ok">(够用,余 {{ capacity - herbCount }} 格)</span></template>
    </p>
    <p v-if="err" class="badge-hard" style="margin: 8px 0">{{ err }}</p>
    <div class="toolbar">
      <button class="btn" @click="save">保存并选用</button>
      <button class="btn ghost" @click="showForm = false">取消</button>
    </div>
  </section>

  <section class="panel">
    <h2>排斗讲究(规则说明)</h2>
    <table class="grid">
      <thead><tr><th style="width: 90px">级别</th><th style="width: 150px">规则</th><th>含义</th></tr></thead>
      <tbody>
        <tr v-for="(r, i) in [
          { level: 'hard', title: '十八反十九畏', desc: '互相犯忌的药不能同抽屉,也不能在上下左右相邻抽屉' },
          { level: 'hard', title: '易混名隔离', desc: '名字只差一字(如生地/熟地)的药不能在相邻格子' },
          { level: 'hard', title: '质重下沉', desc: '矿石贝壳类只能放最下面两层' },
          { level: 'hard', title: '质轻不上底', desc: '花叶类质轻的药不能放最下层' },
          { level: 'soft', title: '同类相聚', desc: '同一功效类、常一起开的药尽量放得近' },
          { level: 'soft', title: '高频居中', desc: '用量最大的一批药要落在中间几层' }
        ]" :key="i">
          <td><span :class="r.level === 'hard' ? 'badge-hard' : 'badge-soft'">{{ r.level === 'hard' ? '硬规矩' : '软讲究' }}</span></td>
          <td>{{ r.title }}</td>
          <td class="muted">{{ r.desc }}</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>
