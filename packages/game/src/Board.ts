import { Schema } from "effect"

export const Faction = Schema.Literals(["Scots", "Welsh", "English"])
export type Faction = typeof Faction.Type

export const FACTIONS: ReadonlyArray<Faction> = ["Scots", "Welsh", "English"]

export const RegionId = Schema.Literals([
  "Moray",
  "Strathclyde",
  "Lancaster",
  "Northumbria",
  "Gwynedd",
  "Warwick",
  "Devon",
  "Essex"
])
export type RegionId = typeof RegionId.Type

export const REGIONS: ReadonlyArray<RegionId> = [
  "Moray",
  "Strathclyde",
  "Lancaster",
  "Northumbria",
  "Gwynedd",
  "Warwick",
  "Devon",
  "Essex"
]

/** Each faction's home region, used by its Support card while that region is unresolved. */
export const HOME: Readonly<Record<Faction, RegionId>> = {
  Scots: "Moray",
  Welsh: "Gwynedd",
  English: "Essex"
}

/** Borders as drawn on the second-edition board. */
const BORDERS: ReadonlyArray<readonly [RegionId, RegionId]> = [
  ["Moray", "Strathclyde"],
  ["Strathclyde", "Lancaster"],
  ["Strathclyde", "Northumbria"],
  ["Lancaster", "Northumbria"],
  ["Lancaster", "Gwynedd"],
  ["Lancaster", "Warwick"],
  ["Northumbria", "Warwick"],
  ["Northumbria", "Essex"],
  ["Gwynedd", "Warwick"],
  ["Gwynedd", "Devon"],
  ["Warwick", "Devon"],
  ["Warwick", "Essex"],
  ["Devon", "Essex"]
]

export const BORDER_PAIRS = BORDERS

export const NEIGHBOURS: Readonly<Record<RegionId, ReadonlyArray<RegionId>>> = Object.fromEntries(
  REGIONS.map((region) => [region, BORDERS.flatMap(([a, b]) => (a === region ? [b] : b === region ? [a] : []))])
) as unknown as Record<RegionId, ReadonlyArray<RegionId>>

export const borders = (a: RegionId, b: RegionId): boolean => NEIGHBOURS[a].includes(b)

export const FactionCounts = Schema.Struct({
  Scots: Schema.Number,
  Welsh: Schema.Number,
  English: Schema.Number
})
export type FactionCounts = typeof FactionCounts.Type

export const emptyCounts = (): FactionCounts => ({ Scots: 0, Welsh: 0, English: 0 })

export const total = (counts: FactionCounts): number => counts.Scots + counts.Welsh + counts.English

export const adjust = (counts: FactionCounts, faction: Faction, by: number): FactionCounts => ({
  ...counts,
  [faction]: counts[faction] + by
})

export const FACTION_ADJECTIVE: Readonly<Record<Faction, string>> = {
  Scots: "Scottish",
  Welsh: "Welsh",
  English: "English"
}
