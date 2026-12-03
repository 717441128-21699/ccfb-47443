<script setup lang="ts">
import { store } from './store'
import HerbPage from './pages/HerbPage.vue'
import CabinetPage from './pages/CabinetPage.vue'
import LayoutPage from './pages/LayoutPage.vue'
</script>

<template>
  <header class="app-header">
    <div>
      <h1>百子柜 · 斗谱编排工具</h1>
      <div class="sub">老斗谱的讲究,新柜子也能排出来</div>
    </div>
    <nav class="tabs">
      <button :class="{ active: store.state.tab === 'herbs' }" @click="store.state.tab = 'herbs'">
        药材清单
      </button>
      <button :class="{ active: store.state.tab === 'cabinet' }" @click="store.state.tab = 'cabinet'">
        药柜设置
      </button>
      <button :class="{ active: store.state.tab === 'layout' }" @click="store.state.tab = 'layout'">
        斗谱编排
      </button>
    </nav>
  </header>

  <main>
    <HerbPage v-if="store.state.tab === 'herbs'" />
    <CabinetPage v-else-if="store.state.tab === 'cabinet'" />
    <LayoutPage v-else />
  </main>
</template>
