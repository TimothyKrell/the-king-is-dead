import { REGIONS, type RegionId } from "@kid/game"

/** Each cell is one of the pack's native 64px terrain tiles. */
export const TILE_SIZE = 4
export const TERRAIN_ROWS = [
  ".........................",
  "...........MMMMM.........",
  "........MMMMMMMM.........",
  "......MMMMMMMMMM.........",
  ".......MMMMMMMMM.........",
  "......MMMMMMMMMMM........",
  ".......MMMMMMMMMMM.......",
  "......MMMMMMMMMMM........",
  ".......SSSSSSSSS.........",
  "......SSSSSSSSSS.........",
  ".......SSSSSSSSSS........",
  "......SSSSSSSSSSS........",
  "........SSSSSSSSSS.......",
  "........LLLLLNNNNN.......",
  "........LLLLLNNNNNN......",
  "........LLLLLNNNNNN......",
  ".......LLLLLLNNNNNNNN....",
  ".......LLLLLLNNNNNNNN....",
  ".......LLLLLLWNNNNNNN....",
  ".......GGGGWWWWWNNNNN....",
  ".......GGGWWWWWWWEEEE....",
  "....GGGGGGWWWWWWWEEEEEEE.",
  ".....GGGGGGWWWWWWEEEEEEE.",
  "....GGGGGGGWWWWWWEEEEEEE.",
  ".....GGGGGGDDDDWWEEEEEEE.",
  "....GGGGDDDDDDDDDEEEEEE..",
  "......DDDDDDDDDDDDEEEEE..",
  "......DDDDDDDDDDDDDEEEE..",
  ".....DDDDDDDDDDDDDDDD....",
  "....DDDDDDDDDDDDDDD......",
  "...DDDDDD................",
  "..DDD....................",
  ".......................FF",
  "................FFFFFFFFF",
  "................FFFFFFFFF",
  "...............FFFFFFFFFF",
  "..............FFFFFFFFFFF"
] as const

const REGION_OF: Readonly<Record<string, RegionId | "France">> = {
  M: "Moray",
  S: "Strathclyde",
  L: "Lancaster",
  N: "Northumbria",
  G: "Gwynedd",
  W: "Warwick",
  E: "Essex",
  D: "Devon",
  F: "France"
}

export const terrainAt = (column: number, row: number): RegionId | "France" | null =>
  REGION_OF[TERRAIN_ROWS[row]?.[column] ?? "."] ?? null

/** The guide's 4×4 flat-ground atlas: edges, corners, strips and isolated cells. */
const atlasAxis = (before: boolean, after: boolean): number => (before ? (after ? 1 : 2) : after ? 0 : 3)

export const TERRAIN_TILES = TERRAIN_ROWS.flatMap((row, y) =>
  Array.from(row).flatMap((_, x) => {
    const region = terrainAt(x, y)
    if (region === null) return []
    const north = terrainAt(x, y - 1) !== null
    const south = terrainAt(x, y + 1) !== null
    const west = terrainAt(x - 1, y) !== null
    const east = terrainAt(x + 1, y) !== null
    return [
      {
        x,
        y,
        region,
        column: atlasAxis(west, east),
        row: atlasAxis(north, south),
        shore: !north || !south || !west || !east
      }
    ]
  })
)

/** Hit areas and borders come from the same cells that draw the terrain. */
export const TERRAIN_REGIONS = REGIONS.map((region) => {
  const tiles = TERRAIN_TILES.filter((tile) => tile.region === region)
  let hit = ""
  let boundary = ""
  let inland = ""
  for (const { x, y } of tiles) {
    const left = x * TILE_SIZE,
      top = y * TILE_SIZE
    const right = left + TILE_SIZE,
      bottom = top + TILE_SIZE
    hit += `M${left},${top}h${TILE_SIZE}v${TILE_SIZE}h-${TILE_SIZE}z`
    const sides = [
      { neighbour: terrainAt(x, y - 1), path: `M${left},${top}H${right}` },
      { neighbour: terrainAt(x + 1, y), path: `M${right},${top}V${bottom}` },
      { neighbour: terrainAt(x, y + 1), path: `M${right},${bottom}H${left}` },
      { neighbour: terrainAt(x - 1, y), path: `M${left},${bottom}V${top}` }
    ]
    for (const side of sides) {
      if (side.neighbour === region) continue
      boundary += side.path
      if (side.neighbour !== null) inland += side.path
    }
  }
  return { region, tiles, hit, boundary, inland }
})
