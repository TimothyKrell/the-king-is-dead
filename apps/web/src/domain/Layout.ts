import type { RegionId } from "@kid/game"
import type { SpriteName } from "./Sprites.ts"

/** Map size in layout units; positions below are in these units. */
export const MAP = { width: 100, height: 148 } as const

export interface Spot {
  /** Centre of the region's pieces, in map coordinates. */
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

/** A deliberately broad, playable Britain; borders follow the game's adjacency graph. */
export const SPOTS: Readonly<Record<RegionId, Spot>> = {
  Moray: {
    x: 47,
    y: 19,
    w: 36,
    h: 17,
    grass: 4,
    short: "MOR",
    decor: [
      { sprite: "terrain/tree-3", x: 3, y: 62, size: 12 },
      { sprite: "terrain/rock-2", x: 96, y: 66, size: 6 }
    ]
  },
  Strathclyde: {
    x: 45,
    y: 41,
    w: 35,
    h: 17,
    grass: 2,
    short: "STR",
    decor: [{ sprite: "terrain/bush-1", x: 97, y: 60, size: 8 }]
  },
  Lancaster: {
    x: 41,
    y: 65,
    w: 30,
    h: 17,
    grass: 1,
    short: "LAN",
    decor: [{ sprite: "terrain/bush-2", x: 45, y: 105, size: 5 }]
  },
  Northumbria: {
    x: 71,
    y: 64,
    w: 32,
    h: 17,
    grass: 3,
    short: "NOR",
    decor: [{ sprite: "terrain/sheep-idle", x: 82, y: 70, size: 6 }]
  },
  Gwynedd: {
    x: 29,
    y: 90,
    w: 30,
    h: 17,
    grass: 4,
    short: "GWY",
    decor: []
  },
  Warwick: {
    x: 56,
    y: 87,
    w: 29,
    h: 17,
    grass: 5,
    short: "WAR",
    decor: []
  },
  Essex: {
    x: 81,
    y: 99,
    w: 29,
    h: 17,
    grass: 1,
    short: "ESS",
    decor: []
  },
  Devon: {
    x: 48,
    y: 111,
    w: 35,
    h: 17,
    grass: 2,
    short: "DEV",
    decor: [{ sprite: "terrain/sheep-grass", x: 4, y: 68, size: 7 }]
  }
}

/** France sits off the south coast, holding the instability discs. */
export const FRANCE = {
  x: 82,
  y: 139,
  w: 32,
  h: 12
} as const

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
