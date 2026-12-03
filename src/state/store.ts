import { computed, reactive, shallowRef, watch } from 'vue'
import type { Map as MlMap } from 'maplibre-gl'
import type { Place, Places, Settlement } from '@/world/types'
import { placesData, settlementData, type LayerName } from '@/world/data'
import type { RouteResult } from '@/routing'
import { HERE } from '@/world/party'
import { FEATURES } from '@/features'

export type Selection = { type: 'place'; id: string } | { type: 'feature'; layer: LayerName; id: string } | { type: 'session'; n: number } | { type: 'member'; id: string } | { type: 'lore'; id: string }
export type Panel = 'none' | 'menu' | 'results' | 'details' | 'directions' | 'sessions' | 'party' | 'glossary' | 'people'

export const store = reactive({
  /** Copies of the bundled data (the city generator watches these). */
  places: structuredClone(placesData) as Places,
  settlements: structuredClone(settlementData) as Settlement[],
  selection: null as Selection | null,
  panel: 'none' as Panel,
  query: '',
  baseLayer: 'map' as BaseLayer,
  /** Opacity of the original drawing when shown. */
  drawingOpacity: 1,
  zoom: 8,
  directions: {
    /** Waypoints: a place id, or "pt:lng,lat" for a point picked on the map (see src/routing). */
    from: '' as string,
    to: '' as string,
    /** Stops added by dragging the route line ("pt:lng,lat", snapped onto a road), in travel order. */
    via: [] as string[],
    mode: 'foot' as 'foot' | 'horse' | 'cart',
    result: null as RouteResult | null,
    error: '',
  },
  /** Right-click menu: screen position and the map point under it. */
  contextMenu: null as null | { x: number; y: number; lngLat: [number, number] },
  /** Distance measuring: points of the path, and the kind of ground for the time estimate. */
  measure: { active: false, points: [] as [number, number][], ground: 'open' as Ground },
  /** Real-world size comparison: whether its card is open, the outlines placed on the map, and the one clicked
   * (it shows the rotate handle). See src/map/compare.ts. */
  compare: { open: false, items: [] as CompareItem[], selected: null as string | null },
  /** The web of connections (WebView.vue): whether it is open, the node in focus, the session it shows the
   * web as of (null: the latest), the kinds of thing filtered out (WEB_GROUPS ids), and whether things with no
   * connections are shown. */
  web: { open: false, focus: null as string | null, session: null as number | null, hidden: [] as string[], unconnected: false },
  /** Phone-sized screen: panels become a bottom sheet (like Google Maps on mobile). */
  mobile: false,
  /** Bottom sheet height on phones: 'min' is a strip above the bottom edge (the map in focus, the page still
   * open), 'peek' about half the screen, 'full' all of it below the search box. */
  sheet: 'peek' as Sheet,
  /** Time of the last long-press (touch "right-click"), so the tap that ends it is ignored. */
  longPressAt: 0,
})

export type Sheet = 'min' | 'peek' | 'full'
/** The look of the map: the normal Google-like one, watercolour (src/map/watercolor.ts), or the original drawing. */
export type BaseLayer = 'map' | 'watercolor' | 'original'
/** The looks offered in the layer button and the menu (watercolour only while FEATURES.watercolor is on). */
export const BASE_LAYERS: { id: BaseLayer; label: string }[] = [
  { id: 'map', label: 'Map' },
  ...(FEATURES.watercolor ? [{ id: 'watercolor' as const, label: 'Watercolour' }] : []),
  { id: 'original', label: 'Drawing' },
]

const phone = window.matchMedia('(max-width: 640px)')
store.mobile = phone.matches
phone.addEventListener('change', (e) => (store.mobile = e.matches))

/** Height the app is laid out in: the window minus the strip kept clear of the phone's navigation bar (style.css). */
export const appHeightPx = () => (document.querySelector('#app > div') as HTMLElement | null)?.clientHeight || window.innerHeight
/** Height of the bottom sheet when peeking (phones). */
export const sheetPeekPx = () => Math.round(appHeightPx() * 0.45)
/** Height of the bottom sheet when lowered: the drag handle, the page's header image (Hero.vue, 112px) and a little more. */
export const SHEET_MIN_PX = 160
/** Height of the bottom sheet at full height: leaves the search box visible above it. */
export const sheetFullPx = () => appHeightPx() - 72
export const sheetPx = (s: Sheet) => (s === 'min' ? SHEET_MIN_PX : s === 'full' ? sheetFullPx() : sheetPeekPx())

// A newly opened page starts with the sheet at half height, except that going from one place or entry to another
// while the sheet is lowered keeps it lowered (tapping around the map keeps the map in view). Synchronous, so a
// camera move started in the same tick (flyToPlace) already sees the new height.
watch(
  () => [store.panel, store.selection] as const,
  ([panel], [old]) => {
    if (!(store.sheet === 'min' && panel === 'details' && old === 'details')) store.sheet = 'peek'
  },
  { flush: 'sync' },
)

export type Ground = 'road' | 'path' | 'open'
/** A real-world outline on the map: which one (id in data/comparisons.geojson), where its centre is, and its turn in degrees. */
export type CompareItem = { id: string; center: [number, number]; rotation: number }

export const mapRef = shallowRef<MlMap | null>(null)

export const placeById = computed(() => new Map(store.places.features.map((f) => [f.properties.id, f])))
/** Parent chain, nearest first: POI → district → city. */
export function ancestorsOf(id: string): Place[] {
  const out: Place[] = []
  for (let p = placeById.value.get(id)?.properties.parent; p && out.length < 8; ) {
    const f = placeById.value.get(p)
    if (!f) break
    out.push(f)
    p = f.properties.parent
  }
  return out
}
export const childrenOf = (id: string): Place[] => store.places.features.filter((f) => f.properties.parent === id)

export function selectPlace(id: string) {
  store.selection = { type: 'place', id }
  store.panel = 'details'
}

/** Opens the directions panel with one end filled in (the other end is kept if it is set).
 * Like Google, directions *to* somewhere start from the current location unless a start is already chosen. */
export function openDirections(end: 'from' | 'to', waypoint: string) {
  const d = store.directions
  const other = end === 'from' ? 'to' : 'from'
  if (d[other] === waypoint) d[other] = ''
  d[end] = waypoint
  if (end === 'to' && !d.from && waypoint !== HERE) d.from = HERE
  d.via = [] // stops belonged to the old route
  d.result = null
  store.contextMenu = null
  store.panel = 'directions'
}

/** Opens a session's page (reference/sessions/<n>.md). */
export function selectSession(n: number) {
  store.selection = { type: 'session', n }
  store.panel = 'details'
}

/** Opens a character's profile (data/party.json). */
export function selectMember(id: string) {
  store.selection = { type: 'member', id }
  store.panel = 'details'
}

/** Opens a Glossary or People entry (data/glossary.json, data/people.json). */
export function selectLore(id: string) {
  store.selection = { type: 'lore', id }
  store.panel = 'details'
}

/** Opens a named map feature (a lake, forest, province, …). */
export function selectFeature(layer: LayerName, id: string) {
  store.selection = { type: 'feature', layer, id }
  store.panel = 'details'
}

/** Closes directions: clears the route and returns to the page that was open before (or closes the panel). */
export function closeDirections() {
  const d = store.directions
  d.from = ''
  d.to = ''
  d.via = []
  d.result = null
  d.error = ''
  if (store.panel === 'directions') store.panel = store.selection ? 'details' : 'none'
}

export function clearSelection() {
  store.selection = null
  if (store.panel === 'details') store.panel = store.query ? 'results' : 'none'
}
