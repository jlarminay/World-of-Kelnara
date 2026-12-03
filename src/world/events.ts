// Events (rank 'event') are one-off happenings, not permanent places. The ones the party reached in the latest
// session (data/journey.json) show from their own detail level; older ones only once the map is zoomed in closer.
import journeyData from '../../data/journey.json'
import type { PlaceProps } from './types'

/** Detail level from which events of earlier sessions are shown (map zoom = 8 + level). */
export const PAST_EVENT_LEVEL = 4

const latest = journeyData.sessions.reduce((a, b) => (b.session > a.session ? b : a))
const current = new Set(latest.stops.map((s) => (typeof s === 'string' ? s : 'place' in s ? s.place : undefined)).filter(Boolean))

/** The detail level a place is shown from: its own minzoom, raised for events of earlier sessions. */
export const shownFrom = (p: PlaceProps): number =>
  p.rank === 'event' && !current.has(p.id) ? Math.max(p.minzoom ?? 0, PAST_EVENT_LEVEL) : p.minzoom
