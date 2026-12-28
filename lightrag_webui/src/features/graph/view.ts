/** Qué se dibuja en el lienzo. Se guarda en este navegador. */
import { local } from '@/lib/storage'

export type View = {
  labels: boolean
  edgeLabels: boolean
  size: 'degree' | 'equal'
  minDegree: number
  hover: boolean
  map: boolean
  halos: boolean
}
export const DEFAULT_VIEW: View = {
  labels: true,
  edgeLabels: true,
  size: 'degree',
  minDegree: 0,
  hover: true,
  map: true,
  halos: true
}
const VIEW_KEY = 'GR-GRAPH-VIEW'
export const loadView = (): View => ({
  ...DEFAULT_VIEW,
  ...local.getJson<Partial<View>>(VIEW_KEY, {})
})
export const saveView = (view: View) => local.setJson(VIEW_KEY, view)
