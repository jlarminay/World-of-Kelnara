// One registry for how each kind of place looks, shared by map pins and UI.
import type { IconNode } from 'lucide'
import {
  Anchor, Apple, Beer, Castle, Church, Crown, House, Landmark, MapPin, Mountain, Pickaxe, Skull,
  Building2, CircleAlert, DoorOpen, ScrollText, UsersRound, BookA, UserRound, TowerControl, TreeDeciduous, Warehouse, Wheat, Tent, Waves, Trees, Flag, Shield, Swords, CircleQuestionMark, Theater, Houses, Goal, Circle, Ship, BrickWall,
} from 'lucide'
import type { PlaceProps, Rank } from './types'

/** Lucide has no cave: a rocky hill with an arched opening at its foot. */
const Cave: IconNode = [
  ['path', { d: 'M2 20 7.5 9.5l2.5 2L13.5 5 18 12l4 8' }],
  ['path', { d: 'M2 20h6v-2a4 4 0 0 1 8 0v2h6' }],
]

/** Lucide has no chasm: two cliff edges with a deep gap between them. */
const Chasm: IconNode = [
  ['path', { d: 'M2 8h7l1 4-1 3 1 5' }],
  ['path', { d: 'M22 8h-7l-1 4 1 3-1 5' }],
]

export interface Category {
  label: string
  color: string
  icon: IconNode
}

/** POI kinds. Unknown kinds fall back to `default`. Add a line here to get a new pin. */
export const KINDS: Record<string, Category> = {
  castle: { label: 'Castle', color: '#129eaf', icon: Castle },
  landmark: { label: 'Landmark', color: '#129eaf', icon: Landmark },
  watchtower: { label: 'Watchtower', color: '#129eaf', icon: TowerControl },
  gate: { label: 'Gate', color: '#129eaf', icon: DoorOpen },
  outpost: { label: 'Outpost', color: '#129eaf', icon: Shield },
  barracks: { label: 'Barracks', color: '#129eaf', icon: Swords },
  shrine: { label: 'Shrine', color: '#8e63ce', icon: Church },
  temple: { label: 'Temple', color: '#8e63ce', icon: Church },
  mine: { label: 'Mine', color: '#8d6e63', icon: Pickaxe },
  quarry: { label: 'Quarry', color: '#8d6e63', icon: Mountain },
  farm: { label: 'Farm', color: '#34a853', icon: Wheat },
  orchard: { label: 'Orchard', color: '#34a853', icon: Apple },
  mill: { label: 'Mill', color: '#34a853', icon: Warehouse },
  grove: { label: 'Grove', color: '#34a853', icon: TreeDeciduous },
  house: { label: 'House', color: '#795548', icon: House },
  hall: { label: 'Meeting hall', color: '#f29900', icon: Theater },
  inn: { label: 'Inn', color: '#f29900', icon: Beer },
  tavern: { label: 'Tavern', color: '#f29900', icon: Beer },
  port: { label: 'Port', color: '#1a73e8', icon: Anchor },
  camp: { label: 'Camp', color: '#e8710a', icon: Tent },
  ruin: { label: 'Ruin', color: '#5f6368', icon: BrickWall },
  sunken: { label: 'Sunken ruin', color: '#0b57d0', icon: Ship },
  cave: { label: 'Cave', color: '#5f6368', icon: Cave },
  chasm: { label: 'Chasm', color: '#5f6368', icon: Chasm },
  abyss: { label: 'Abyss', color: '#202124', icon: Skull }, // the only skull on the map
  tree: { label: 'Tree', color: '#188038', icon: TreeDeciduous },
  event: { label: 'Event', color: '#d93025', icon: CircleAlert },
  rumored: { label: 'Rumored location', color: '#e8710a', icon: CircleQuestionMark },
  // an ordinary spot where something happened (a camp, a clearing, a cave): a plain dot on the map, no icon
  site: { label: 'Site', color: '#5f6368', icon: Circle },
  default: { label: 'Point of interest', color: '#5f6368', icon: MapPin },
}

/** Towns and villages (and camps, settlements…) are one category: a small grey badge with houses. */
export const TOWN_INFO: Category = { label: 'Town', color: '#202124', icon: Houses }

export const RANK_INFO: Record<Rank, Category> = {
  capital: { label: 'Capital city', color: '#202124', icon: Crown },
  city: { label: 'City', color: '#202124', icon: Building2 },
  town: TOWN_INFO,
  village: TOWN_INFO,
  district: { label: 'District', color: '#5f6368', icon: Flag },
  farm: { label: 'Farm', color: '#34a853', icon: Wheat },
  poi: KINDS.default,
  event: KINDS.event,
}

/** Session pages (reference/sessions), in search results and their header. Same purple as the party's trail. */
export const SESSION_INFO: Category = { label: 'Session', color: '#5e35b1', icon: ScrollText }

/** Characters in search results. */
export const MEMBER_INFO: Category = { label: 'Party member', color: '#1a73e8', icon: UsersRound }

/** Glossary words and people (data/glossary.json, data/people.json). */
export const GLOSSARY_INFO: Category = { label: 'Glossary', color: '#00897b', icon: BookA }
export const PEOPLE_INFO: Category = { label: 'Person', color: '#e37400', icon: UserRound }
/** Side quests (data/quests.json). */
export const QUEST_INFO: Category = { label: 'Side quest', color: '#c5221f', icon: Goal }

export const FEATURE_INFO: Record<string, Category> = {
  lake: { label: 'Lake', color: '#1a73e8', icon: Waves },
  river: { label: 'River', color: '#1a73e8', icon: Waves },
  forest: { label: 'Forest', color: '#188038', icon: Trees },
  mountain_range: { label: 'Mountain range', color: '#8d6e63', icon: Mountain },
  province: { label: 'Province', color: '#5f6368', icon: Flag },
  water: { label: 'Sea', color: '#1a73e8', icon: Waves },
  water_wall: { label: 'Wall of water', color: '#1a73e8', icon: Waves },
  region: { label: 'Region', color: '#5f6368', icon: MapPin },
}

/** Places that get a coloured pin on the map (everything except settlements and districts). */
export const isPinned = (p: PlaceProps) => p.rank === 'poi' || p.rank === 'farm' || p.rank === 'event'

export function categoryOf(p: PlaceProps): Category {
  if (p.rank === 'event') return KINDS.event
  if (isPinned(p)) return KINDS[p.kind] ?? (p.rank === 'farm' ? KINDS.farm : KINDS.default)
  return RANK_INFO[p.rank] ?? KINDS.default
}

export const pinImageId = (kind: string) => `pin-${KINDS[kind] ? kind : 'default'}`
