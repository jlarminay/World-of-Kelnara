/**
 * Large-city layout: for a city drawn by hand as districts (areas.geojson), not as a radius.
 *
 * The Emerald Citadel is ~60 km across on this map, so at the deepest zoom 1 km is only ~12 px:
 * no houses, just neighbourhoods. Each district is cut into wards (Voronoi cells, kept inside the
 * district's own outline), wards into blocks of a km or two, with wide streets between wards and
 * narrow ones between blocks (the gaps show the urban colour underneath). Main streets are drawn by
 * hand (settlements.json `streets`), and every edge between two wards is a straight street, so the
 * streets make one network; blocks near a main street line up with it and stop at its edge. A plaza
 * marks the centre, named places can get grounds (a landmark area, optionally with a castle keep),
 * one place can be ringed by gardens (small green plots with narrow paths, a few buildings), and a
 * road runs just inside the city wall with a clear strip along it.
 *
 * Classes (all prefixed `l-`, drawn by their own style layers with zooms for this scale):
 *   l-block, l-slum, l-park, l-plaza, l-landmark, l-keep (areas); l-avenue, l-street (lines)
 */
import type { Position } from 'geojson'
import type { Settlement } from '@/world/types'
import { KM_PER_DEG } from '@/world/coords'
import { pointInRing, rng, type Rng } from '@/world/geo'
import { layers, placesData } from '@/world/data'
import { area, centroid, clipHalf, gridCells, inset, voronoi, type LocalCity, type Props, type V } from './city'

type Ring = V[]

/** The part of any polygon inside a convex counter-clockwise one. */
function clipToConvex(subject: Ring, convex: Ring): Ring {
  let out = subject
  for (let i = 0; i < convex.length && out.length >= 3; i++) {
    const a = convex[i], b = convex[(i + 1) % convex.length]
    const e: V = [b[0] - a[0], b[1] - a[1]]
    const n: V = [e[1], -e[0]] // outward normal of a CCW edge
    out = clipHalf(out, n, n[0] * a[0] + n[1] * a[1])
  }
  return out
}

/** Dart throwing inside a ring, at least `spacing` km apart. */
function scatterIn(r: Rng, ring: Ring, spacing: number): V[] {
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1])
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const pts: V[] = []
  const tries = Math.round(((x1 - x0) * (y1 - y0)) / (spacing * spacing)) * 30
  for (let t = 0; t < tries; t++) {
    const p: V = [r.range(x0, x1), r.range(y0, y1)]
    if (!pointInRing(p, ring)) continue
    if (pts.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < spacing * r.range(0.85, 1.15))) continue
    pts.push(p)
  }
  return pts
}

export function generateDistrictCity(s: Settlement, center: Position): LocalCity {
  const r = rng(s.seed)
  const toKm = (p: Position): V => [(p[0] - center[0]) * KM_PER_DEG, (p[1] - center[1]) * KM_PER_DEG]
  const feature = (id: string) => {
    const f = layers.areas.features.find((f) => f.properties?.id === id)
    if (!f) throw new Error(`${s.id}: area ${id} not found`)
    return f
  }
  const areaRing = (id: string): Ring => {
    const g = feature(id).geometry
    if (g.type !== 'Polygon') throw new Error(`${s.id}: area ${id} is not a polygon`)
    return (g.coordinates[0] as Position[]).slice(0, -1).map(toKm)
  }
  const placeKm = (id: string): V => {
    const f = placesData.features.find((f) => f.properties.id === id)
    if (!f) throw new Error(`${s.id}: place ${id} not found`)
    return toKm(f.geometry.coordinates)
  }
  const areas: LocalCity['areas'] = []
  const lines: LocalCity['lines'] = []
  const addPoly = (ring: Ring, props: Props) => void (ring.length >= 3 && areas.push({ props, ring }))
  const dist = (a: V, b: V) => Math.hypot(a[0] - b[0], a[1] - b[1])

  const city = areaRing(s.boundary!)
  const inCity = (p: V) => pointInRing(p, city)
  const districts = (s.districts ?? []).map((d) => ({ ...d, ring: areaRing(d.area) }))

  // Grounds: the centre plaza and any named landmarks (ellipses). Blocks stay out of them.
  const grounds = [
    { at: [0, 0] as V, rx: 0.9, ry: 0.9, keep: false },
    ...(s.landmarks ?? []).map((l) => ({ at: placeKm(l.place), rx: l.km, ry: l.kmY ?? l.km, keep: !!l.keep })),
  ]
  grounds.forEach((g, i) => {
    const ring: Ring = []
    const ph = r.range(0, 6)
    for (let k = 0; k < 28; k++) {
      const a = (k / 28) * Math.PI * 2, w = 1 + 0.08 * Math.sin(3 * a + ph)
      ring.push([g.at[0] + Math.cos(a) * g.rx * w, g.at[1] + Math.sin(a) * g.ry * w])
    }
    addPoly(ring.filter(inCity), { class: i === 0 ? 'l-plaza' : 'l-landmark' })
    if (g.keep) keep(g.at, Math.min(g.rx, g.ry) * 0.42)
  })
  const inGrounds = (p: V) => grounds.some((g) => ((p[0] - g.at[0]) / g.rx) ** 2 + ((p[1] - g.at[1]) / g.ry) ** 2 < 1.1 ** 2)

  /** A castle: a keep with a tower at each corner, `h` km from its middle to its sides. */
  function keep(at: V, h: number) {
    const rect = (x: number, y: number, w: number, hh: number): Ring => [[x - w, y - hh], [x + w, y - hh], [x + w, y + hh], [x - w, y + hh]]
    addPoly(rect(at[0], at[1], h * 1.3, h), { class: 'l-keep' })
    const t = h * 0.32
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) addPoly(rect(at[0] + sx * h * 1.3, at[1] + sy * h, t, t), { class: 'l-keep' })
  }

  // Roads that cut the blocks: the hand-drawn main streets, the main street to the gate, the wall road.
  const cuts: { pts: V[]; half: number }[] = []
  const mainLines: V[][] = [] // the main roads, for ward streets to meet
  const smooth = (pts: V[]): V[] => {
    for (let n = 0; n < 2; n++)
      pts = [pts[0], ...pts.slice(0, -1).flatMap((a, i) => {
        const b = pts[i + 1]
        return [[0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]] as V[]
      }), pts[pts.length - 1]]
    return pts
  }
  for (const street of s.streets ?? []) {
    const pts = smooth(street.map(toKm)).filter(inCity)
    if (pts.length < 2) continue
    lines.push({ props: { class: 'l-avenue' }, pts })
    cuts.push({ pts, half: 0.25 })
    mainLines.push(pts)
  }
  for (const f of layers.roads.features) {
    if (f.properties?.city !== s.placeId || f.geometry.type !== 'LineString') continue
    const pts = (f.geometry.coordinates as Position[]).map(toKm)
    cuts.push({ pts, half: 0.3 })
    mainLines.push(pts)
  }
  let wallLine: V[] = []
  if (s.wall) {
    const g = feature(s.wall.line).geometry
    if (g.type !== 'LineString') throw new Error(`${s.id}: wall ${s.wall.line} is not a line`)
    const wall = (g.coordinates as Position[]).map(toKm)
    // the side of the wall the city is on
    const a0 = wall[0], b0 = wall[1], l0 = dist(a0, b0)
    const n0: V = [-(b0[1] - a0[1]) / l0, (b0[0] - a0[0]) / l0], mid: V = [(a0[0] + b0[0]) / 2, (a0[1] + b0[1]) / 2]
    const side = inCity([mid[0] + n0[0] * 0.5, mid[1] + n0[1] * 0.5]) ? 1 : -1
    const normal = (i: number): V => {
      const a = wall[Math.max(0, i - 1)], b = wall[Math.min(wall.length - 1, i + 1)], l = dist(a, b)
      return [(-(b[1] - a[1]) / l) * side, ((b[0] - a[0]) / l) * side]
    }
    const road = wall.map((p, i) => { const n = normal(i); return [p[0] + n[0] * s.wall!.roadKm, p[1] + n[1] * s.wall!.roadKm] as V })
    // the full length of the wall: carry the road on past both ends, then keep the stretch inside the city
    const pts = longestInside(extend(road, 6))
    if (pts.length >= 2) {
      lines.push({ props: { class: 'l-avenue' }, pts })
      mainLines.push(pts)
    }
    cuts.push({ pts: extend(wall, 6), half: s.wall.clearKm })
    wallLine = extend(wall, 6)
  }

  /** A polyline carried on `km` past each end, straight along its end segments. */
  function extend(pts: V[], km: number): V[] {
    const out = (a: V, b: V): V => { const l = dist(a, b); return [b[0] + ((b[0] - a[0]) / l) * km, b[1] + ((b[1] - a[1]) / l) * km] }
    return [out(pts[1], pts[0]), ...pts, out(pts[pts.length - 2], pts[pts.length - 1])]
  }
  /** The longest unbroken stretch of a polyline inside the city, sampled every 0.1 km. */
  function longestInside(pts: V[], ok: (p: V) => boolean = inCity): V[] {
    let best: V[] = [], run: V[] = []
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], n = Math.max(1, Math.ceil(dist(a, b) / 0.1))
      for (let k = 0; k < (i === pts.length - 2 ? n + 1 : n); k++) {
        const p: V = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]
        if (ok(p)) run.push(p)
        else { if (run.length > best.length) best = run; run = [] }
      }
    }
    return run.length > best.length ? run : best
  }

  /** Splits a shape where a road runs through it, leaving the road's width clear. */
  function carve(poly: Ring): Ring[] {
    let pieces = [poly]
    for (const { pts, half } of cuts)
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1], e: V = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(e[0], e[1])
        if (l < 1e-9) continue
        const u: V = [e[0] / l, e[1] / l], n: V = [-u[1], u[0]]
        pieces = pieces.flatMap((p) => {
          // only where this stretch of road actually passes: across the line, and along the segment
          const ds = p.map((q) => (q[0] - a[0]) * n[0] + (q[1] - a[1]) * n[1])
          const ts = p.map((q) => (q[0] - a[0]) * u[0] + (q[1] - a[1]) * u[1])
          if (Math.min(...ds) > half || Math.max(...ds) < -half || Math.max(...ts) < 0 || Math.min(...ts) > l) return [p]
          const c = n[0] * a[0] + n[1] * a[1]
          const left = clipHalf(p, [-n[0], -n[1]], -(c + half)), right = clipHalf(p, n, c - half)
          // the part beside the stretch (past its ends) stays whole: clip only within the segment's span
          const before = clipHalf(p, u, u[0] * a[0] + u[1] * a[1]), after = clipHalf(p, [-u[0], -u[1]], -(u[0] * b[0] + u[1] * b[1]))
          const within = (q: Ring) => clipHalf(clipHalf(q, [-u[0], -u[1]], -(u[0] * a[0] + u[1] * a[1])), u, u[0] * b[0] + u[1] * b[1])
          return [within(left), within(right), before, after].filter((q) => q.length >= 3)
        })
      }
    return pieces
  }

  /** The road segment nearest a point, if within `reach` km: the drawn roads and the main street (not the wall). */
  const roadSegs = [...lines.map((l) => l.pts), ...cuts.filter((c) => c.half < 0.5).map((c) => c.pts)]
    .flatMap((pts) => pts.slice(0, -1).map((a, i) => [a, pts[i + 1]] as [V, V]))
  function nearestRoad(p: V, reach: number): [V, V] | undefined {
    let best: [V, V] | undefined, bd = reach
    for (const [a, b] of roadSegs) {
      const e: V = [b[0] - a[0], b[1] - a[1]], l2 = e[0] ** 2 + e[1] ** 2
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * e[0] + (p[1] - a[1]) * e[1]) / l2))
      const d = dist(p, [a[0] + e[0] * t, a[1] + e[1] * t])
      if (d < bd) { bd = d; best = [a, b] }
    }
    return best
  }
  const segDist = (p: V, a: V, b: V) => {
    const e: V = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * e[0] + (p[1] - a[1]) * e[1]) / (e[0] ** 2 + e[1] ** 2)))
    return dist(p, [a[0] + e[0] * t, a[1] + e[1] * t])
  }
  const longestEdge = (poly: Ring): [V, V] =>
    poly.map((a, i) => [a, poly[(i + 1) % poly.length]] as [V, V]).reduce((x, y) => (dist(...y) > dist(...x) ? y : x))

  const garden = s.gardens && { at: placeKm(s.gardens.place), ...s.gardens }
  const inGarden = (p: V) => !!garden && dist(p, garden.at) < garden.km

  // Wards: Voronoi over every district's seeds; each ward takes the sizes of the district its seed is in.
  const seeds = districts.flatMap((d) => scatterIn(r, d.ring, d.wardKm).map((p) => ({ p, d })))
  // Ward corners closer than this are merged, so streets meet at clean junctions rather than short jogs.
  const corners: V[] = []
  const snap = (p: V): V => corners.find((c) => dist(c, p) < 0.35) ?? (corners.push(p), p)
  const cells = voronoi(seeds.map((x) => ({ p: x.p, kind: 'urban' as const })), Math.max(...districts.map((d) => d.wardKm)) * 2.5)
    .map((cell) => cell.map(snap).filter((q, k, all) => all.indexOf(q) === k))

  // Ward streets: every edge between two wards is a straight street, so together they make one network.
  // None inside the gardens; where the gardens meet the city, the street also cuts the garden plots.
  // A street is split where it crosses a main road, so each piece ends on a junction (for directions).
  // a ward is garden when most of its land is near enough (a ward cut off by the coast may have its seed out at
  // sea, beyond the gardens, while its land is beside the castle)
  const isGardenSeed = cells.map((cell, i) => {
    if (!garden || cell.length < 3) return inGarden(seeds[i].p)
    // sample the ward's land every 0.25 km: garden if most of it is within reach
    const xs = cell.map((q) => q[0]), ys = cell.map((q) => q[1])
    let land = 0, near = 0
    for (let x = Math.min(...xs); x < Math.max(...xs); x += 0.25)
      for (let y = Math.min(...ys); y < Math.max(...ys); y += 0.25) {
        const q: V = [x, y]
        if (!pointInRing(q, cell) || !inCity(q)) continue
        land++
        if (inGarden(q)) near++
      }
    return land ? near / land > 0.5 : inGarden(seeds[i].p)
  })
  const nearWall = (q: V) => !!s.wall && wallLine.slice(0, -1).some((a, k) => segDist(q, a, wallLine[k + 1]) < s.wall!.roadKm)
  const cornerId = new Map(corners.map((c, i) => [c, i]))
  const edges = new Map<string, { a: V; b: V; wards: number[] }>()
  cells.forEach((cell, i) =>
    cell.forEach((a, k) => {
      const b = cell[(k + 1) % cell.length], ia = cornerId.get(a)!, ib = cornerId.get(b)!
      const key = ia < ib ? `${ia},${ib}` : `${ib},${ia}`
      const e = edges.get(key) ?? { a, b, wards: [] }
      e.wards.push(i)
      edges.set(key, e)
    }),
  )
  /** Where segment a-b crosses a main road, as fractions along it. */
  function crossings(a: V, b: V): number[] {
    const d: V = [b[0] - a[0], b[1] - a[1]], ts: number[] = []
    for (const pts of mainLines)
      for (let k = 0; k < pts.length - 1; k++) {
        const c = pts[k], e: V = [pts[k + 1][0] - c[0], pts[k + 1][1] - c[1]]
        const den = d[0] * e[1] - d[1] * e[0]
        if (Math.abs(den) < 1e-12) continue
        const w: V = [c[0] - a[0], c[1] - a[1]]
        const t = (w[0] * e[1] - w[1] * e[0]) / den, u = (w[0] * d[1] - w[1] * d[0]) / den
        if (t > 1e-6 && t < 1 - 1e-6 && u >= 0 && u <= 1) ts.push(t)
      }
    return ts.sort((x, y) => x - y)
  }
  /** A street from u to v that wanders off the straight line and back (its ends stay put, for the junctions). */
  function meander(u: V, v: V): V[] {
    const l = dist(u, v), n = Math.max(2, Math.round(l / 0.3)), amp = Math.min(0.14, l * 0.12)
    const nx = -(v[1] - u[1]) / l, ny = (v[0] - u[0]) / l
    let pts: V[] = []
    for (let k = 0; k <= n; k++) {
      const t = k / n, o = k === 0 || k === n ? 0 : r.range(-1, 1) * amp * Math.sin(Math.PI * t)
      pts.push([u[0] + (v[0] - u[0]) * t + nx * o, u[1] + (v[1] - u[1]) * t + ny * o])
    }
    pts = [pts[0], ...pts.slice(0, -1).flatMap((a, k) => {
      const b = pts[k + 1]
      return [[0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]] as V[]
    }), pts[n]]
    return pts
  }
  for (const { a, b, wards } of edges.values()) {
    if (wards.length !== 2) continue // the edge of the Voronoi box, outside the city
    const [i, j] = wards
    if (isGardenSeed[i] && isGardenSeed[j]) continue
    const run = inCity(a) && inCity(b) ? [a, b] : longestInside([a, b])
    if (run.length < 2) continue
    const p = run[0], q = run[run.length - 1], ts = [0, ...crossings(p, q), 1]
    const at = (t: number): V => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
    for (let k = 0; k < ts.length - 1; k++) {
      const u = at(ts[k]), v = at(ts[k + 1])
      if (dist(u, v) < 0.05 || nearWall(at((ts[k] + ts[k + 1]) / 2))) continue // the bit between the wall road and the wall
      // streets in and around the slums wander; blocks keep clear of the bends
      const slum = seeds[i].d.slum || seeds[j].d.slum
      const pts = slum ? meander(u, v) : [u, v]
      lines.push({ props: { class: 'l-street' }, pts })
      if (slum) cuts.push({ pts, half: 0.16 })
    }
    if (isGardenSeed[i] || isGardenSeed[j]) cuts.push({ pts: [p, q], half: 0.2 })
  }

  // Streets cut off from the rest (e.g. one left alone at the edge of the gardens) are dropped: every street
  // must be reachable from the main roads.
  {
    const streets = lines.filter((l) => l.props.class === 'l-street')
    const net = [...mainLines, ...streets.map((l) => l.pts)]
    const par = net.map((_, i) => i)
    const find = (x: number): number => (par[x] === x ? x : (par[x] = find(par[x])))
    const touches = (q: V, pts: V[]) => pts.slice(0, -1).some((a, k) => segDist(q, a, pts[k + 1]) < 0.01)
    net.forEach((l, i) =>
      [l[0], l[l.length - 1]].forEach((e) => net.forEach((m, j) => { if (j !== i && touches(e, m)) par[find(i)] = find(j) })),
    )
    // the network is the largest group (the main roads and nearly every street)
    const size = new Map<number, number>()
    net.forEach((_, i) => size.set(find(i), (size.get(find(i)) ?? 0) + 1))
    const main = [...size].reduce((a, b) => (b[1] > a[1] ? b : a))[0], cut = new Set(streets.filter((_, k) => find(mainLines.length + k) !== main))
    for (let k = lines.length - 1; k >= 0; k--) if (cut.has(lines[k])) lines.splice(k, 1)
  }

  seeds.forEach(({ p, d }, i) => {
    const cell = cells[i]
    if (cell.length < 3) return
    const isGarden = isGardenSeed[i]
    // the streets between wards; none in the gardens, whose plots keep their own narrow paths. Wards are kept
    // to the city, not their district, so districts blend into each other along ragged ward edges.
    const inner = isGarden ? cell : inset(cell, d.streetKm / 2)
    if (inner.length < 3) return
    const ward = clipToConvex(city, inner)
    if (ward.length < 3 || Math.abs(area(ward)) < d.blockKm * d.blockKm * 0.5) return

    if (isGarden) return // laid out below, across all the gardens at once
    if (d.slum) {
      // the slums: small, ragged buildings packed in at odd angles, with the odd empty lot
      const huts = scatterIn(r, ward, d.blockKm)
      voronoi(huts.map((q) => ({ p: q, kind: 'urban' as const })), d.blockKm * 3).forEach((hc) => {
        if (hc.length < 3 || r.chance(0.07)) return
        const hin = inset(hc, d.laneKm / 2 + r.range(0, 0.05))
        if (hin.length < 3) return
        const cls = r.chance(d.green) ? 'l-park' : 'l-slum'
        for (const hut of carve(clipToConvex(ward, hin))) {
          if (hut.length < 3 || Math.abs(area(hut)) < d.blockKm * d.blockKm * 0.08) continue
          if (inGrounds(centroid(hut))) continue
          addPoly(hut, { class: cls })
        }
      })
      return
    }
    if (r.chance(d.green * 0.4)) {
      for (const piece of carve(ward)) if (!inGrounds(centroid(piece))) addPoly(piece, { class: 'l-park' })
      return
    }
    // the block grid runs along the nearest road, with a grid line on it, so the road follows the gaps between
    // blocks; away from roads it follows the ward's longest side
    const su = d.blockKm * r.range(0.85, 1.15), sv = su * r.range(1.1, 1.6)
    const along = nearestRoad(p, d.wardKm) ?? longestEdge(ward)
    const ang = Math.atan2(along[1][1] - along[0][1], along[1][0] - along[0][0])
    const v: V = [-Math.sin(ang), Math.cos(ang)]
    const offV = (((along[0][0] * v[0] + along[0][1] * v[1]) % sv) + sv) % sv
    for (const cellBlock of gridCells(inner, ang, su, sv, d.laneKm / 2, r.range(0, su), offV)) {
      const cls = r.chance(d.green) ? 'l-park' : r.chance(0.03) ? 'l-plaza' : 'l-block'
      for (const block of carve(clipToConvex(city, cellBlock))) {
        if (block.length < 3 || Math.abs(area(block)) < su * sv * 0.15) continue
        if (inGrounds(centroid(block))) continue
        addPoly(block, { class: cls })
      }
    }
  })

  // Gardens: small irregular plots with narrow paths, a few of them buildings (courts, elders' houses), laid out
  // across all the garden wards at once so the plots run on from one ward to the next without a seam.
  if (garden) {
    const gardenCells = cells.filter((c, i) => isGardenSeed[i] && c.length >= 3)
    const inGardens = (q: V) => inCity(q) && gardenCells.some((c) => pointInRing(q, c))
    const xs = gardenCells.flatMap((c) => c.map((q) => q[0])), ys = gardenCells.flatMap((c) => c.map((q) => q[1]))
    const box: Ring = [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)], [Math.min(...xs), Math.max(...ys)]]
    const plots = scatterIn(r, box, garden.plotKm).filter(inGardens)
    voronoi(plots.map((q) => ({ p: q, kind: 'urban' as const })), garden.plotKm * 3).forEach((pc) => {
      if (pc.length < 3) return
      const pin = inset(pc, 0.05)
      if (pin.length < 3) return
      const cls = r.chance(garden.buildings) ? 'l-block' : 'l-park'
      // keep each plot to the gardens: its parts in each garden ward (no gap between them), then the city's land
      for (const c of gardenCells) {
        const part = clipToConvex(pin, c)
        if (part.length < 3) continue
        for (const plot of carve(clipToConvex(city, part))) {
          if (plot.length < 3 || Math.abs(area(plot)) < garden.plotKm * garden.plotKm * 0.04) continue
          if (inGrounds(centroid(plot))) continue
          addPoly(plot, { class: cls })
        }
      }
    })
  }

  const order = ['l-park', 'l-block', 'l-slum', 'l-plaza', 'l-landmark', 'l-keep']
  areas.sort((a, b) => order.indexOf(a.props.class as string) - order.indexOf(b.props.class as string))
  return { areas, lines }
}
