// Watercolour map style (prototype): the same data painted like a watercolour map. Instead of a style of its own,
// it restyles the normal map's layers in place (and puts them back when turned off), so pins, routes and the
// session trail keep working.
//
// Underneath everything is one sheet of paper: data/generated/watercolor-paper.webp, baked from
// tools/watercolor-paper.svg (see tools/bake-paper.html) and pinned to the world, so it grows with the map when
// zooming like the coastline does. The sea, lakes, forests and so on are see-through washes over it, so the paper
// shows through the paint, and each wash is a little darker along its edge, where the pigment gathers as it dries.
import type { Feature, FeatureCollection, LineString, Polygon, MultiPolygon, Position } from 'geojson'
import type { LayerSpecification, Map as MlMap } from 'maplibre-gl'
import { watch } from 'vue'
import paperUrl from '../../data/generated/watercolor-paper.webp?url'
import { store } from '@/state/store'
import { layers } from '@/world/data'
import { BASE_ZOOM } from '@/world/coords'

const z = (level: number) => BASE_ZOOM + level
type Stops = [number, number][]
const ramp = (stops: Stops) => ['interpolate', ['linear'], ['zoom'], ...stops.flat()] as never
const half = (stops: Stops, sign: 1 | -1): Stops => stops.map(([zz, w]) => [zz, (sign * w) / 2])

/** Where the paper lies: the whole area the map can be moved to (maxBounds in controller.ts). */
const PAPER: [[number, number], [number, number], [number, number], [number, number]] = [[-1.6, 1.8], [1.6, 1.8], [1.6, -1.8], [-1.6, -1.8]]

// ---- shapes ----

/** Twice the signed area of a ring: positive when it runs anticlockwise. */
const area2 = (r: Position[]) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1] }, 0)
/** The ring running the given way round. */
const wind = (r: Position[], anticlockwise: boolean) => (area2(r) > 0 === anticlockwise ? r : [...r].reverse())
const polygonsOf = (fc: FeatureCollection) =>
  fc.features.flatMap((f) => {
    const g = f.geometry as Polygon | MultiPolygon
    return g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []
  })

/** The outlines of a layer's shapes as lines that always have the inside on their left (outer rings anticlockwise,
 * holes clockwise), so a line offset to the left (negative) falls inside the shape and to the right outside it. */
function outlines(fc: FeatureCollection): FeatureCollection<LineString> {
  return {
    type: 'FeatureCollection',
    features: polygonsOf(fc).flatMap((rings) => rings.map((r, i): Feature<LineString> => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: wind(r, i === 0) } }))),
  }
}

/** The sea: everything that is not land (a large square with the land cut out of it). */
function sea(): FeatureCollection<Polygon> {
  const outer = wind([[-20, -20], [20, -20], [20, 20], [-20, 20], [-20, -20]], true)
  const holes = polygonsOf(layers.land as FeatureCollection).map((rings) => wind(rings[0], false))
  return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [outer, ...holes] } }] }
}

// ---- colours ----

const WATER = '#7fabcc' // sea, lakes and rivers alike, so a river runs into the water without a seam
const INK = '#5a4632'
const HALO = 'rgba(245, 238, 221, 0.85)'

/** A darker band of pigment along the inside (or, for the coast, the seaward side) of a wash's edge. */
function edge(id: string, source: string, color: string, width: Stops, side: 1 | -1, opacity: number): LayerSpecification {
  return {
    id, type: 'line', source, layout: { 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': ramp(width), 'line-offset': ramp(half(width, side)), 'line-opacity': opacity, 'line-blur': ramp(width) },
  }
}

/** Layers added for this style, each with the layer it goes under. */
const LAYERS: [LayerSpecification, string][] = [
  [{ id: 'wc-paper', type: 'raster', source: 'wc-paper', paint: { 'raster-fade-duration': 0 } }, 'land'],
  // the sea's wash, its darker coastal band, and a faint pencil line along the shore
  [{ id: 'wc-sea', type: 'fill', source: 'wc-sea', paint: { 'fill-color': WATER, 'fill-opacity': 0.62, 'fill-antialias': false } }, 'lakes'],
  [edge('wc-coast', 'wc-land-lines', '#4c7fa6', [[z(0), 10], [z(4), 26], [z(8), 60]], 1, 0.4), 'lakes'],
  [{ id: 'wc-shore', type: 'line', source: 'wc-land-lines', layout: { 'line-join': 'round' },
    paint: { 'line-color': '#6d6150', 'line-width': ramp([[z(0), 0.6], [z(6), 1.2]]), 'line-blur': 0.6, 'line-opacity': 0.45 } }, 'lakes'],
  [edge('wc-mountain-edge', 'wc-mountain-lines', '#8f7550', [[z(0), 3], [z(6), 12]], -1, 0.35), 'ridges'],
  [edge('wc-forest-edge', 'wc-forest-lines', '#5d8545', [[z(0), 3], [z(6), 12]], -1, 0.4), 'area-farmland'],
  [edge('wc-lake-edge', 'wc-lake-lines', '#4c7fa6', [[z(0), 2], [z(6), 9]], -1, 0.45), 'heimdall'],
]

// ---- the normal map's paint properties to change: [layer, property, watercolour value] ----

type Prop = Parameters<MlMap['setPaintProperty']>[1]
type Val = Parameters<MlMap['setPaintProperty']>[2]
const PAINT: [string, Prop, Val][] = [
  // beyond the paper (only seen zoomed right out): about the colour the sea wash makes on it
  ['sea', 'background-color', '#aec5d3'],
  // the land is bare paper
  ['land', 'fill-opacity', 0],
  // washes: see-through, so the paper shows through
  ['arid', 'fill-color', '#e3bf7c'],
  ['arid', 'fill-opacity', 0.45],
  ['mountains', 'fill-color', '#b49b75'],
  ['mountains', 'fill-opacity', 0.5],
  ['ridges', 'line-color', '#8f7a5a'],
  ['ridges', 'line-blur', 2],
  ['ridges', 'line-opacity', 0.45],
  ['forests', 'fill-color', '#8db473'],
  ['forests', 'fill-opacity', 0.5],
  ['area-urban', 'fill-color', '#c9a983'],
  ['area-urban', 'fill-opacity', 0.4],
  ['area-farmland', 'fill-color', '#c9d29a'],
  ['area-farmland', 'fill-opacity', 0.35],
  ['area-wall', 'line-color', '#8a7354'],
  ['lakes', 'fill-color', WATER],
  ['lakes', 'fill-opacity', 0.62],
  ['rivers', 'line-color', WATER],
  ['rivers', 'line-opacity', 0.75],
  ['rivers', 'line-blur', 0.6],
  // Heimdall, the wall of water: a lighter, softer band
  ['heimdall', 'line-opacity', 0.5],
  ['heimdall', 'line-blur', 6],
  ['heimdall-crest', 'line-opacity', 0.6],
  ['label-heimdall', 'text-halo-color', 'rgba(60, 100, 140, 0.45)'],
  ['borders', 'line-color', '#a0524a'],
  ['borders', 'line-blur', 0.8],
  // roads as thin ink strokes instead of white roads with a casing
  ['road-highway-case', 'line-opacity', 0],
  ['road-road-case', 'line-opacity', 0],
  ['road-highway', 'line-color', '#8b5e3c'],
  ['road-highway', 'line-width', ramp([[z(0), 1.2], [z(3), 2], [z(6), 3.5]])],
  ['road-highway', 'line-opacity', 0.8],
  ['road-road', 'line-color', '#9a7656'],
  ['road-road', 'line-width', ramp([[z(1), 0.8], [z(3), 1.4], [z(6), 2.5]])],
  ['road-road', 'line-opacity', 0.75],
  ['road-trail', 'line-color', '#a38a6c'],
  // labels in brown ink with a paper-coloured halo
  ['label-province', 'text-color', '#8a6d52'],
  ['label-region', 'text-color', '#6d5a44'],
  ['label-water', 'text-color', '#3f6f96'],
  ['label-lake', 'text-color', '#3f6f96'],
  ['place-settlement', 'text-color', ['match', ['get', 'rank'], ['capital', 'city'], INK, '#7a6650']],
  ...['label-province', 'label-region', 'label-river', 'place-settlement', 'place-district', 'place-poi'].map((id): [string, Prop, Val] => [id, 'text-halo-color', HALO]),
]

export function setupWatercolor(map: MlMap) {
  let ready = false
  const saved = new Map<string, { layer: string; prop: Prop; value: Val }>()

  function enable() {
    if (!ready) {
      // the paper (1.5 MB) and the extra shapes are only loaded the first time the style is turned on
      map.addSource('wc-paper', { type: 'image', url: paperUrl, coordinates: PAPER })
      map.addSource('wc-sea', { type: 'geojson', data: sea() })
      map.addSource('wc-land-lines', { type: 'geojson', data: outlines(layers.land as FeatureCollection) })
      map.addSource('wc-lake-lines', { type: 'geojson', data: outlines(layers.lakes as FeatureCollection) })
      map.addSource('wc-forest-lines', { type: 'geojson', data: outlines(layers.forests as FeatureCollection) })
      map.addSource('wc-mountain-lines', { type: 'geojson', data: outlines(layers.mountains as FeatureCollection) })
      for (const [layer, before] of LAYERS) map.addLayer({ ...layer, layout: { ...layer.layout, visibility: 'none' } } as LayerSpecification, before)
      ready = true
    }
    for (const [layer, prop, value] of PAINT) {
      if (!map.getLayer(layer)) continue
      const key = `${layer}|${prop}`
      if (!saved.has(key)) saved.set(key, { layer, prop, value: map.getPaintProperty(layer, prop) })
      map.setPaintProperty(layer, prop, value)
    }
    for (const [{ id }] of LAYERS) map.setLayoutProperty(id, 'visibility', 'visible')
    // rivers under the sea and the lakes, so their ends don't show in the water they run into
    map.moveLayer('rivers', 'wc-sea')
  }

  function disable() {
    if (!ready) return
    for (const { layer, prop, value } of saved.values()) map.setPaintProperty(layer, prop, value) // undefined puts back the default
    saved.clear()
    for (const [{ id }] of LAYERS) map.setLayoutProperty(id, 'visibility', 'none')
    map.moveLayer('rivers', 'wc-lake-edge') // back above the lakes, where the normal map has them
  }

  watch(() => store.baseLayer === 'watercolor', (on) => (on ? enable() : disable()), { immediate: true })
}
