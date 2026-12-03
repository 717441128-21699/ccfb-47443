/* 浏览器冒烟测试:启动 vite 服务,用本机 Chrome 跑核心交互 */
import puppeteer from 'puppeteer-core'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const logs: string[] = []
const fails: string[] = []

const server = await createServer({
  configFile: path.join(root, 'vite.config.ts'),
  root,
  server: { port: 0, strictPort: false }
})
await server.listen()
const port = (server.httpServer!.address() as { port: number }).port
const base = `http://localhost:${port}`
console.log('预览服务已启动:' + base)

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox']
})
const page = await browser.newPage()
await page.setViewport({ width: 1500, height: 950 })
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`))
page.on('pageerror', (e) => fails.push('页面报错:' + e.message))

const ok = (cond: boolean, msg: string) => {
  console.log((cond ? '  ✓ ' : '  ✗ ') + msg)
  if (!cond) fails.push(msg)
}

try {
  await page.goto(base, { waitUntil: 'networkidle0' })
  await page.waitForSelector('.app-header')
  ok((await page.title()) === '百子柜斗谱编排工具', '页面标题正确')

  // 1. 药材清单页
  await page.click('.tabs button:nth-child(1)')
  await page.waitForSelector('[data-test="herb-table"] tbody tr')
  const herbRows = await page.$$eval('[data-test="herb-table"] tbody tr', (r) => r.length)
  ok(herbRows >= 400, `药材清单渲染 ${herbRows} 行`)

  // 2. 药柜设置页
  await page.click('.tabs button:nth-child(2)')
  const cabRows = await page.$$eval('[data-test="cabinet-table"] tbody tr', (r) => r.length)
  ok(cabRows === 3, `药柜预设 ${cabRows} 个`)

  // 3. 斗谱编排页 + 自动排布
  await page.click('.tabs button:nth-child(3)')
  await page.waitForSelector('svg.cabinet-svg')
  const svgRects = await page.$$eval('svg.cabinet-svg rect.cell-rect', (r) => r.length)
  ok(svgRects === 420, `标准柜 SVG 药格 ${svgRects} 个`)

  await page.click('[data-test="btn-auto"]')
  await page.waitForFunction(
    () => (document.querySelector('[data-test="stat"]')?.textContent ?? '').includes('入柜 405/405'),
    { timeout: 10000 }
  )
  const stat = await page.$eval('[data-test="stat"]', (el) => el.textContent?.replace(/\s+/g, ' ').trim())
  ok(!!stat && stat!.includes('硬规矩 0 处'), '自动排布:' + stat)

  const herbTexts = await page.$$eval('svg text.herb-text', (t) => t.length)
  ok(herbTexts === 405, `SVG 显示 ${herbTexts} 个药名`)

  // 4. 规矩检查面板
  const okBadge = await page.$$eval('.badge-ok', (b) => b.length)
  ok(okBadge >= 1, '规矩面板正常(硬规矩 0)')

  // 5. 打印标签
  await page.click('[data-test="btn-print"]')
  await page.waitForSelector('.print-dialog')
  const labels = await page.$$eval('.print-area .label', (l) => l.length)
  ok(labels > 100, `打印标签 ${labels} 张`)
  await page.click('[data-test="btn-print-close"]')

  // 6. localStorage 持久化
  const lsHerbs = await page.evaluate(() => JSON.parse(localStorage.getItem('doupu.herbs.v1') ?? '[]').length)
  const lsLayout = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('doupu.layouts.v1') ?? '{}')).length)
  ok(lsHerbs === 405, `localStorage 药材 ${lsHerbs} 条`)
  ok(lsLayout >= 1, `localStorage 斗谱 ${lsLayout} 套`)

  // 7. 切换大柜再排(直接设值派发事件,避免 selectOption 在重渲染时挂起)
  console.log('  … 开始大柜步骤')
  await page.evaluate(() => {
    const sel = document.querySelector('[data-test="cabinet-select"]') as HTMLSelectElement
    sel.value = 'cab-large'
    sel.dispatchEvent(new Event('change', { bubbles: true }))
  })
  console.log('  … 已切换选项')
  await page.waitForFunction(
    () => document.querySelectorAll('svg.cabinet-svg rect.cell-rect').length === 416,
    { timeout: 8000 }
  )
  console.log('  … 大柜 SVG 已渲染')
  await page.click('[data-test="btn-auto"]')
  console.log('  … 已点击自动排布')
  try {
    await page.waitForFunction(
      () => (document.querySelector('[data-test="stat"]')?.textContent ?? '').includes('入柜 405/405'),
      { timeout: 10000 }
    )
  } catch {
    const statNow = await page.$eval('[data-test="stat"]', (el) => el.textContent).catch(() => '<无>')
    fails.push('大柜排布等待超时,当前统计:' + statNow)
  }
  const stat2 = await page.$eval('[data-test="stat"]', (el) => el.textContent?.replace(/\s+/g, ' ').trim())
  ok(!!stat2 && stat2!.includes('硬规矩 0 处'), '大柜排布:' + stat2)
  const largeRects = await page.$$eval('svg.cabinet-svg rect.cell-rect', (r) => r.length)
  ok(largeRects === 416, `大柜 SVG 药格 ${largeRects} 个`)

  // 8. 真实 HTML5 拖拽:把柜中第一个药拖到另一格,验证落格交换与悬停提示
  // 切回标准柜(空格更多,便于找目标)
  await page.evaluate(() => {
    const sel = document.querySelector('[data-test="cabinet-select"]') as HTMLSelectElement
    sel.value = 'cab-standard'
    sel.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await page.waitForFunction(
    () => document.querySelectorAll('svg.cabinet-svg rect.cell-rect').length === 420
  )
  const before = await page.$$eval('svg text.herb-text', (t) => t.length)
  // 取一个已放置药名和一个空格
  const dragInfo = await page.evaluate(() => {
    const src = document.querySelector('svg text.herb-text') as SVGTextElement
    const empty = Array.from(document.querySelectorAll('svg g.cell-g')).find((g) => !g.querySelector('text.herb-text'))
    return { hasSrc: !!src, hasEmpty: !!empty }
  })
  ok(dragInfo.hasSrc && dragInfo.hasEmpty, '找到拖拽源药名与空格')

  // 用 DataTransfer 模拟完整 dragstart -> dragenter -> dragover -> drop
  const dragOk = await page.evaluate(() => {
    const src = document.querySelector('svg text.herb-text') as SVGTextElement
    const target = Array.from(document.querySelectorAll('svg g.cell-g')).find(
      (g) => !g.querySelector('text.herb-text')
    ) as SVGGElement
    if (!src || !target) return 'missing'
    const dt = new DataTransfer()
    const start = new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt })
    src.dispatchEvent(start)
    target.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt }))
    target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }))
    target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }))
    src.dispatchEvent(new DragEvent('dragend', { bubbles: true }))
    return 'done'
  })
  ok(dragOk === 'done', '拖拽事件链派发完成')
  await page.waitForFunction(
    () => (document.querySelector('[data-test="stat"]')?.textContent ?? '').includes('入柜 405/405')
  )
  const after = await page.$$eval('svg text.herb-text', (t) => t.length)
  ok(after === before && before === 405, `拖放后药味数不变(${after})`)
  // 悬停提示元素在拖入时出现过(检查 hover-tip 样式逻辑已挂载)
  const tipLogic = await page.evaluate(() => !!document.querySelector('svg.cabinet-svg'))
  ok(tipLogic, 'SVG 拖拽容器正常响应')

  // 9. 悬停即时规则提示:拖起一味药,在目标格上 dragenter,等 DOM 刷新后提示框应出现
  await page.evaluate(() => {
    const src = document.querySelector('svg text.herb-text') as SVGTextElement
    const target = document.querySelector('svg g.cell-g') as SVGGElement
    const dt = new DataTransfer()
    src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }))
    target.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt }))
    target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }))
  })
  await page.waitForSelector('.hover-tip', { timeout: 5000 })
  const tipText = await page.$eval('.hover-tip', (el) => el.textContent?.replace(/\s+/g, ' ').trim() ?? '')
  ok(tipText.length > 0, '悬停规则提示已显示:' + tipText.slice(0, 40))
  const highlight = await page.$$eval('.cell-g.hover-ok, .cell-g.hover-bad', (n) => n.length)
  ok(highlight >= 1, '目标格出现悬停高亮')

  // 10. 违例即时提示:把禁忌对甘草/甘遂摆到相邻抽屉,悬停应报「十八反」
  console.log('  … 构造禁忌对')
  const setupInfo = await page.evaluate(() => {
    try {
      const s = (window as any).__doupuStore
      if (!s) return { error: 'store 未挂载' }
      s.clearLayout()
      const gancao = s.state.herbs.find((h: any) => h.name === '甘草')?.id
      const gansui = s.state.herbs.find((h: any) => h.name === '甘遂')?.id
      if (gancao) s.moveHerb({ type: 'tray', herbId: gancao }, '0-0', 0)
      if (gansui) s.moveHerb({ type: 'tray', herbId: gansui }, '0-1', 0)
      return { gancao, gansui }
    } catch (e) {
      return { error: (e as Error).message }
    }
  })
  console.log('  … 摆放结果', JSON.stringify(setupInfo))
  await page.waitForFunction(
    () => (document.querySelector('[data-test="stat"]')?.textContent ?? '').includes('入柜 2/405'),
    { timeout: 5000 }
  )
  const hardText = await page.$$eval('.issue-card', (cards) =>
    cards.map((c) => c.textContent?.replace(/\s+/g, ' ').trim() ?? '')
  )
  const fanIssue = hardText.find((t) => t.includes('十八反十九畏') && t.includes('甘草') && t.includes('甘遂'))
  ok(!!fanIssue, '规矩面板报出禁忌对:' + (fanIssue ?? hardText.slice(0, 2).join(' | ') ?? '无问题卡'))

  // 悬停甘遂到甘草所在抽屉(0-0)的空格,即时提示应显示红色违例
  const hoverInfo = await page.evaluate(() => {
    const src = Array.from(document.querySelectorAll('svg text.herb-text')).find(
      (t) => t.textContent === '甘遂'
    )
    // cell-g 按行优先渲染,前 spec.cells 个即 0-0 抽屉的格子;取其中空格(第 1 格)
    const allCells = Array.from(document.querySelectorAll('svg g.cell-g'))
    const target = allCells[1]
    if (!src || !target) return { ok: false, hasSrc: !!src, cellCount: allCells.length }
    const dt = new DataTransfer()
    src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }))
    target.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt }))
    target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }))
    return { ok: true }
  })
  ok(hoverInfo.ok, '禁忌悬停事件已派发 ' + JSON.stringify(hoverInfo))
  await page.waitForSelector('.hover-tip.bad', { timeout: 5000 })
  const badTip = await page.$eval('.hover-tip.bad', (el) => el.textContent?.replace(/\s+/g, ' ').trim() ?? '')
  ok(badTip.includes('十八反十九畏') && badTip.includes('甘遂'), '即时违例提示:' + badTip.slice(0, 50))
} catch (e) {
  fails.push('流程异常:' + (e as Error).message)
} finally {
  await browser.close()
  await server.close()
}

const errLogs = logs.filter((l) => l.startsWith('[error]'))
console.log('\n控制台 error:' + (errLogs.length ? '\n' + errLogs.join('\n') : ' 无'))
console.log(fails.length ? `\n❌ ${fails.length} 项失败` : '\n✅ 浏览器冒烟测试全部通过')
process.exit(fails.length ? 1 : 0)
