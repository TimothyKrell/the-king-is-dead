import { describe, expect, it } from "@effect/vitest"
import { Result } from "effect"
import { aiIntent, applyIntent, seededRandom, setupGame, viewFor } from "../src/index.ts"

describe("casual AI", () => {
  it("finishes 2-, 3- and 4-player games using only each acting player's view", () => {
    for (const count of [2, 3, 4]) {
      for (let seed = 1; seed <= 8; seed++) {
        const random = seededRandom(seed)
        let game = setupGame({
          players: Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: `Player ${i}` })),
          seed,
          startPlayer: 0
        })
        for (let turn = 0; turn < 400 && game.result === null; turn++) {
          const player = game.players[game.current]!
          const view = viewFor(game, player.id)
          expect(view.players.filter((p) => p.id !== player.id).every((p) => p.hand === null)).toBe(true)
          const result = applyIntent(game, player.id, aiIntent(view, random))
          if (Result.isFailure(result)) throw new Error(result.failure)
          game = result.success.state
        }
        expect(game.result).not.toBeNull()
      }
    }
  })

  it("refuses to play from a spectator view", () => {
    const game = setupGame({
      players: [
        { id: "a", name: "A" },
        { id: "b", name: "B" }
      ],
      seed: 1,
      startPlayer: 0
    })
    expect(() => aiIntent(viewFor(game, null), seededRandom(1))).toThrow("own view")
  })
})
