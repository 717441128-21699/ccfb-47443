import type { CabinetSpec } from '../types'

// ── 十八反十九畏(禁忌药对)────────────────────────────────
// 每条:[药名A, 药名B, 禁忌出处]
export interface TabooPair {
  a: string
  b: string
  source: string
}

function expand(groups: string[][], list: string[][], source: string): TabooPair[] {
  const out: TabooPair[] = []
  for (const [ga, gb] of list) {
    const A = groups.find((g) => g[0] === ga)
    const B = groups.find((g) => g[0] === gb)
    if (!A || !B) throw new Error(`禁忌组缺失:${ga}/${gb}`)
    for (const a of A.slice(1)) for (const b of B.slice(1)) out.push({ a, b, source })
  }
  return out
}

// 十八反
const FAN_GROUPS: string[][] = [
  ['甘草', '甘草'],
  ['甘遂组', '甘遂', '京大戟', '红大戟', '海藻', '芫花'],
  ['乌头类', '川乌', '草乌', '附子'],
  ['蒌贝蔹及', '半夏', '瓜蒌', '天花粉', '川贝母', '浙贝母', '白蔹', '白及'],
  ['藜芦', '藜芦'],
  ['诸参辛芍', '人参', '西洋参', '党参', '南沙参', '北沙参', '丹参', '玄参', '苦参', '细辛', '赤芍', '白芍']
]
const FAN_LIST: string[][] = [
  ['甘草', '甘遂组'],
  ['乌头类', '蒌贝蔹及'],
  ['藜芦', '诸参辛芍']
]

// 十九畏(柜中无犀角、巴豆霜等,从实有药味收录)
const WEI: [string, string][] = [
  ['硫黄', '芒硝'],
  ['水银', '砒石'],
  ['狼毒', '密陀僧'],
  ['巴豆', '牵牛子'],
  ['丁香', '郁金'],
  ['芒硝', '三棱'],
  ['肉桂', '赤石脂'],
  ['人参', '五灵脂']
]

export const TABOO_PAIRS: TabooPair[] = [
  ...expand(FAN_GROUPS, FAN_LIST, '十八反'),
  ...WEI.map(([a, b]) => ({ a, b, source: '十九畏' }))
]

// ── 易混药名(自动规则漏检的补充对,自动规则:同长度且仅差一字)────
export const CONFUSABLE_EXTRA: [string, string][] = [
  ['川牛膝', '牛膝'],
  ['胡黄连', '黄连'],
  ['银柴胡', '柴胡'],
  ['石决明', '决明子'],
  ['鹿角', '鹿角胶'],
  ['鹿角', '鹿角霜'],
  ['莲子', '莲子心']
]

// ── 药柜预设 ─────────────────────────────────────────────
export const DEFAULT_CABINETS: CabinetSpec[] = [
  { id: 'cab-small', name: '小型药柜', rows: 8, cols: 10, cells: 3, preset: true },
  { id: 'cab-standard', name: '标准百子柜', rows: 10, cols: 14, cells: 3, preset: true },
  { id: 'cab-large', name: '大型斗柜', rows: 13, cols: 16, cells: 2, preset: true }
]

// ── 规则文案 ─────────────────────────────────────────────
export const RULE_DOC = [
  { level: 'hard', title: '十八反十九畏', desc: '互相犯忌的药不能同抽屉,也不能在上下左右相邻抽屉' },
  { level: 'hard', title: '易混名隔离', desc: '名字只差一字(如生地/熟地)的药不能在相邻格子' },
  { level: 'hard', title: '质重下沉', desc: '矿石贝壳类只能放最下面两层' },
  { level: 'hard', title: '质轻不上底', desc: '花叶类质轻的药不能放最下层' },
  { level: 'soft', title: '同类相聚', desc: '同一功效类、常一起开的药尽量放得近' },
  { level: 'soft', title: '高频居中', desc: '用量最大的一批药要落在中间几层伸手可及处' }
]
