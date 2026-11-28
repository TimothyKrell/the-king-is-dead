import { describe, expect, it } from "@effect/vitest"
import { BORDER_PAIRS, REGIONS } from "@kid/game"
import { MAP, SPOTS } from "./Layout.ts"
import { TERRAIN_ROWS, TERRAIN_TILES, TILE_SIZE, terrainAt } from "./Terrain.ts"

describe("the terrain board", () => {
  it("draws exactly the engine's regional borders on the square grid", () => {
    const borders = new Set<string>()
    for (const tile of TERRAIN_TILES) {
      if (tile.region === "France") continue
      for (const neighbour of [terrainAt(tile.x + 1, tile.y), terrainAt(tile.x, tile.y + 1)]) {
        if (neighbour === null || neighbour === tile.region) continue
        expect(neighbour).not.toBe("France")
        borders.add([tile.region, neighbour].toSorted().join("/"))
      }
    }
    expect([...borders].toSorted()).toEqual(BORDER_PAIRS.map((pair) => pair.toSorted().join("/")).toSorted())
    for (const [a, b] of BORDER_PAIRS) expect(SPOTS[a].grass).not.toBe(SPOTS[b].grass)
  })

  it("keeps each region connected, its pieces on land, and the grid within the map", () => {
    expect(TERRAIN_ROWS.length * TILE_SIZE).toBe(MAP.height)
    for (const row of TERRAIN_ROWS) expect(row.length * TILE_SIZE).toBe(MAP.width)
    for (const region of [...REGIONS, "France"] as const) {
      const tiles = TERRAIN_TILES.filter((tile) => tile.region === region)
      const remaining = new Set(tiles.map(({ x, y }) => `${x},${y}`))
      const queue = [tiles[0]!]
      while (queue.length > 0) {
        const { x, y } = queue.pop()!
        if (!remaining.delete(`${x},${y}`)) continue
        for (const [dx, dy] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1]
        ] as const) {
          const neighbour = tiles.find((tile) => tile.x === x + dx && tile.y === y + dy)
          if (neighbour !== undefined) queue.push(neighbour)
        }
      }
      expect(remaining.size).toBe(0)
    }
    for (const region of REGIONS) {
      const spot = SPOTS[region]
      expect(terrainAt(Math.floor(spot.x / TILE_SIZE), Math.floor(spot.y / TILE_SIZE))).toBe(region)
    }
  })
})
