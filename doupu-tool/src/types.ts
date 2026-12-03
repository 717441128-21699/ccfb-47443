// 全局类型定义

/** 质地:heavy 矿石贝壳质重 / light 花叶质轻 / normal 普通 */
export type WeightClass = 'heavy' | 'normal' | 'light'

export interface Herb {
  id: string
  /** 正名 */
  name: string
  /** 别名 */
  alias: string[]
  /** 功效类,如「解表药」 */
  category: string
  weight: WeightClass
  /** 月调剂频次(剂/月),数值越大越常用 */
  frequency: number
}

export interface CabinetSpec {
  id: string
  name: string
  /** 行数(纵向抽屉数) */
  rows: number
  /** 列数(横向抽屉数) */
  cols: number
  /** 每个抽屉分格数 2 | 3 | 4 */
  cells: number
  /** 是否内置预设(预设不可删除) */
  preset?: boolean
}

/** 斗谱:key = 抽屉id「行-列」,value = 各格药材 id,空位为 null */
export type Layout = Record<string, (string | null)[]>

export type RuleLevel = 'hard' | 'soft'

export interface RuleIssue {
  level: RuleLevel
  rule: string
  message: string
  /** 涉及的抽屉 id */
  drawers?: string[]
  /** 涉及的药材 id */
  herbIds?: string[]
}

export interface LayoutReport {
  hard: RuleIssue[]
  soft: RuleIssue[]
  /** 总格子数 */
  capacity: number
  /** 已放药味数 */
  placed: number
  /** 未安排的药材 */
  unplaced: string[]
}

/** 拖拽来源:柜内格子或待安排药盘 */
export interface DragSource {
  type: 'cell' | 'tray'
  drawerId?: string
  cellIndex?: number
  herbId: string
}
