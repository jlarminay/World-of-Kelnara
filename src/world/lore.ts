// The Glossary (data/glossary.json), People (data/people.json) and Side quests (data/quests.json): things that aren't places on the map.
import glossaryData from '../../data/glossary.json'
import peopleData from '../../data/people.json'
import questsData from '../../data/quests.json'
import { GLOSSARY_INFO, PEOPLE_INFO, QUEST_INFO, type Category } from './categories'

export type LoreKind = 'glossary' | 'people' | 'quests'

export interface LoreEntry {
  kind: LoreKind
  id: string
  name: string
  /** Heading it is listed under. */
  category: string
  /** Other spellings, found and linked in the session notes. */
  aliases?: string[]
  text: string
  /** Related glossary ids, people ids or place ids. */
  see?: string[]
  /** Places that matter to them (people), or where it happens (side quests). */
  places?: string[]
  /** Session it first comes up in. */
  first?: number
}

const load = (kind: LoreKind, data: { entries: Omit<LoreEntry, 'kind'>[] }): LoreEntry[] => data.entries.map((e) => ({ ...e, kind }))

export const lore: Record<LoreKind, LoreEntry[]> = {
  glossary: load('glossary', glossaryData),
  people: load('people', peopleData),
  quests: load('quests', questsData),
}
/** Every entry, of every kind. */
export const allLore = [...lore.glossary, ...lore.people, ...lore.quests]
export const LORE_INFO: Record<LoreKind, Category> = { glossary: GLOSSARY_INFO, people: PEOPLE_INFO, quests: QUEST_INFO }
export const LORE_TITLE: Record<LoreKind, string> = { glossary: 'Glossary', people: 'People', quests: 'Side quests' }

const byId = new Map(allLore.map((e) => [e.id, e]))
export const loreById = (id: string) => byId.get(id)

/** Entries grouped by category, in the order the categories first appear in the file. */
export function loreGroups(kind: LoreKind) {
  const groups = new Map<string, LoreEntry[]>()
  for (const e of lore[kind]) groups.set(e.category, [...(groups.get(e.category) ?? []), e])
  return [...groups].map(([category, entries]) => ({ category, entries }))
}

/** People linked to a place. */
export const peopleAt = (placeId: string) => lore.people.filter((e) => e.places?.includes(placeId))
/** Pill colours for a side quest's status (its category). */
export const QUEST_STATUS: Record<string, string> = {
  Ongoing: 'bg-blue-100 text-blue-800',
  Completed: 'bg-green-100 text-green-800',
  Failed: 'bg-red-100 text-red-800',
}
/** The status pill classes for an entry, or null when it isn't a side quest. */
export const statusPill = (e: LoreEntry) => (e.kind === 'quests' ? QUEST_STATUS[e.category] ?? 'bg-muted text-muted-foreground' : null)

/** Side quests that happen at a place. */
export const questsAt = (placeId: string) => lore.quests.filter((e) => e.places?.includes(placeId))
/** How an entry is described in a list of related things: its kind and category, or just "Side quest" (its category is its status). */
export const loreSub = (e: LoreEntry) => (e.kind === 'quests' ? LORE_INFO.quests.label : `${LORE_INFO[e.kind].label} · ${e.category}`)
/** Every entry linked to a place (its places or see list name it): people, then side quests, then glossary words. */
export const loreAt = (placeId: string) =>
  [...lore.people, ...lore.quests, ...lore.glossary].filter((e) => e.places?.includes(placeId) || e.see?.includes(placeId))
