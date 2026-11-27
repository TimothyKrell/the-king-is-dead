import { BORDER_PAIRS, type RegionId } from "@kid/game"
import type { SpriteName } from "./Sprites.ts"

/** Map size in layout units; positions below are in these units. */
export const MAP = { width: 100, height: 146 } as const

export interface Spot {
  /** Centre of the island. */
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  /** Grass colour, one of the five Tiny Swords tilemaps. */
  readonly grass: 1 | 2 | 3 | 4 | 5
  readonly short: string
  readonly decor: ReadonlyArray<{
    readonly sprite: SpriteName
    readonly x: number
    readonly y: number
    readonly size: number
  }>
}

/** Britain from the Highlands to the Channel, laid out as islands joined by bridges. */
export const SPOTS: Readonly<Record<RegionId, Spot>> = {
  Moray: {
    x: 54,
    y: 14,
    w: 46,
    h: 20,
    grass: 4,
    short: "MOR",
    decor: [
      { sprite: "terrain/tree-3", x: 3, y: 62, size: 12 },
      { sprite: "terrain/rock-2", x: 96, y: 66, size: 6 }
    ]
  },
  Strathclyde: {
    x: 46,
    y: 36,
    w: 42,
    h: 19,
    grass: 2,
    short: "STR",
    decor: [{ sprite: "terrain/bush-1", x: 97, y: 60, size: 8 }]
  },
  Lancaster: {
    x: 23,
    y: 59,
    w: 40,
    h: 20,
    grass: 1,
    short: "LAN",
    decor: [{ sprite: "terrain/tree-4", x: 3, y: 66, size: 11 }]
  },
  Northumbria: {
    x: 76,
    y: 57,
    w: 42,
    h: 20,
    grass: 3,
    short: "NOR",
    decor: [{ sprite: "terrain/sheep-idle", x: 96, y: 70, size: 7 }]
  },
  Gwynedd: {
    x: 18,
    y: 83,
    w: 34,
    h: 20,
    grass: 5,
    short: "GWY",
    decor: []
  },
  Warwick: {
    x: 56,
    y: 81,
    w: 36,
    h: 20,
    grass: 1,
    short: "WAR",
    decor: []
  },
  Essex: {
    x: 82.5,
    y: 102,
    w: 34,
    h: 20,
    grass: 2,
    short: "ESS",
    decor: []
  },
  Devon: {
    x: 42,
    y: 115,
    w: 44,
    h: 19,
    grass: 3,
    short: "DEV",
    decor: [{ sprite: "terrain/sheep-grass", x: 4, y: 68, size: 7 }]
  }
}

/** France sits off the south coast, holding the instability discs. */
export const FRANCE = { x: 80, y: 135, w: 36, h: 14 } as const

export const BRIDGES: ReadonlyArray<readonly [RegionId, RegionId]> = BORDER_PAIRS

export const CLOUDS: ReadonlyArray<{
  readonly sprite: SpriteName
  readonly y: number
  readonly size: number
  readonly duration: number
  readonly delay: number
}> = [
  { sprite: "terrain/cloud-1", y: 3, size: 34, duration: 95, delay: -20 },
  { sprite: "terrain/cloud-4", y: 44, size: 28, duration: 120, delay: -70 },
  { sprite: "terrain/cloud-6", y: 92, size: 30, duration: 105, delay: -40 },
  { sprite: "terrain/cloud-3", y: 124, size: 24, duration: 130, delay: -100 }
]
