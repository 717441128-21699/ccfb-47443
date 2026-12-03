import type { CabinetSpec } from '../types'

export interface Pos {
  row: number
  col: number
}

export const drawerId = (r: number, c: number) => `${r}-${c}`

export function parseDrawerId(id: string): Pos {
  const [row, col] = id.split('-').map(Number)
  return { row, col }
}

export function allDrawerIds(spec: CabinetSpec): string[] {
  const out: string[] = []
  for (let r = 0; r < spec.rows; r++) for (let c = 0; c < spec.cols; c++) out.push(drawerId(r, c))
  return out
}

/** 上下左右相邻抽屉 id */
export function neighborDrawers(spec: CabinetSpec, id: string): string[] {
  const { row, col } = parseDrawerId(id)
  const deltas = [[-1, 0], [1, 0], [0, -1], [0, 1]]
  const out: string[] = []
  for (const [dr, dc] of deltas) {
    const r = row + dr
    const c = col + dc
    if (r >= 0 && r < spec.rows && c >= 0 && c < spec.cols) out.push(drawerId(r, c))
  }
  return out
}

export function isAdjacentDrawer(spec: CabinetSpec, a: string, b: string): boolean {
  return neighborDrawers(spec, a).includes(b)
}

/** 中间几层:去掉最上两层和最下两层;行数不足时去掉首尾各一层 */
export function middleRows(spec: CabinetSpec): number[] {
  const margin = spec.rows >= 6 ? 2 : 1
  const out: number[] = []
  for (let r = margin; r < spec.rows - margin; r++) out.push(r)
  return out
}

export function isMiddleRow(spec: CabinetSpec, row: number): boolean {
  return middleRows(spec).includes(row)
}

/** 最下两层 */
export function bottomTwoRows(spec: CabinetSpec): number[] {
  return [spec.rows - 2, spec.rows - 1].filter((r) => r >= 0)
}

/** 格子是否相邻:同一抽屉内,或所在抽屉上下左右相邻 */
export function cellsAdjacent(
  spec: CabinetSpec,
  d1: string,
  _c1: number,
  d2: string,
  _c2: number
): boolean {
  if (d1 === d2) return true
  return isAdjacentDrawer(spec, d1, d2)
}

export function drawerDistance(a: string, b: string): number {
  const pa = parseDrawerId(a)
  const pb = parseDrawerId(b)
  return Math.abs(pa.row - pb.row) + Math.abs(pa.col - pb.col)
}

/** 抽屉中心坐标(用于布局评分) */
export function drawerCenter(id: string): Pos {
  return parseDrawerId(id)
}
