import { Result } from "effect"
import {
  applyIntent,
  emptyCounts,
  FACTIONS,
  REGIONS,
  setupGame,
  type Choice,
  type FactionCounts,
  type GameState,
  type Intent,
  type RegionId
} from "../src/index.ts"

export const players = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: `Player ${i}` }))

export const newGame = (count: number, seed = 1, startPlayer = 0): GameState =>
  setupGame({ players: players(count), seed, startPlayer })

export const counts = (Scots: number, Welsh: number, English: number): FactionCounts => ({
  Scots,
  Welsh,
  English
})

/** A state with every region empty and open, for hand-built scenarios. */
export const blankBoard = (count = 2): GameState => {
  const game = newGame(count)
  return {
    ...game,
    regions: Object.fromEntries(
      REGIONS.map((region) => [region, { followers: emptyCounts(), control: null }])
    ) as GameState["regions"],
    supply: counts(10, 10, 10),
    players: game.players.map((player) => ({ ...player, court: emptyCounts() }))
  }
}

export const withRegion = (
  state: GameState,
  region: RegionId,
  followers: FactionCounts,
  control: GameState["regions"][RegionId]["control"] = null
): GameState => ({
  ...state,
  regions: { ...state.regions, [region]: { followers, control } }
})

export const apply = (state: GameState, player: string, intent: Intent): GameState => {
  const result = applyIntent(state, player, intent)
  if (Result.isFailure(result)) throw new Error(result.failure)
  return result.success.state
}

export const applied = (state: GameState, player: string, intent: Intent) => {
  const result = applyIntent(state, player, intent)
  if (Result.isFailure(result)) throw new Error(result.failure)
  return result.success
}

export const rejection = (state: GameState, player: string, intent: Intent): string => {
  const result = applyIntent(state, player, intent)
  if (Result.isSuccess(result)) throw new Error("Expected the intent to be rejected.")
  return result.failure
}

export const play = (
  card: string,
  choice: Choice,
  summon: { region: RegionId; faction: (typeof FACTIONS)[number] } | null
): Intent => ({ _tag: "Play", card, choice, summon })

export const pass: Intent = { _tag: "Pass" }

/** Every follower in the game, wherever it is. */
export const followerTotal = (state: GameState): number =>
  FACTIONS.reduce(
    (sum, faction) =>
      sum +
      state.supply[faction] +
      REGIONS.reduce((n, region) => n + state.regions[region].followers[faction], 0) +
      state.players.reduce((n, player) => n + player.court[faction], 0),
    0
  )

export { randomChoice, randomIntent } from "../src/Ai.ts"
