import { Result } from "effect"
import {
  applyIntent,
  emptyCounts,
  FACTIONS,
  manoeuvreOptions,
  negotiableSlots,
  openRegions,
  outmanoeuvreOptions,
  previewCard,
  REGIONS,
  setupGame,
  summonOptions,
  SUPPORT_FACTION,
  supportRegions,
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

const pickOne = <A>(items: ReadonlyArray<A>, random: () => number): A => items[Math.floor(random() * items.length)]!

/** A random legal choice for a card, built from the engine's own option lists. */
export const randomChoice = (
  state: GameState,
  player: string,
  kind: GameState["players"][number]["hand"][number]["kind"],
  random: () => number
): Choice => {
  const faction = SUPPORT_FACTION[kind]
  if (faction !== undefined) {
    const regions = supportRegions(state, faction)
    return {
      _tag: "Support",
      region: regions.length === 0 || state.supply[faction] === 0 ? null : pickOne(regions, random)
    }
  }
  switch (kind) {
    case "Assemble": {
      const open = openRegions(state)
      const target = (placed: (typeof FACTIONS)[number]) =>
        state.supply[placed] === 0 || open.length === 0 ? null : pickOne(open, random)
      return { _tag: "Assemble", Scots: target("Scots"), Welsh: target("Welsh"), English: target("English") }
    }
    case "Negotiate": {
      const slots = negotiableSlots(state)
      if (slots.length < 2) return { _tag: "Negotiate", swap: null }
      const a = pickOne(slots, random)
      const b = pickOne(
        slots.filter((slot) => slot !== a),
        random
      )
      const disc = random() < 0.5 ? state.track[a]!.region : state.track[b]!.region
      return { _tag: "Negotiate", swap: { a, b, disc } }
    }
    case "Manoeuvre": {
      const options = manoeuvreOptions(state, player)
      return { _tag: "Manoeuvre", swap: options.length === 0 ? null : pickOne(options, random) }
    }
    case "Outmanoeuvre": {
      const { full, partial } = outmanoeuvreOptions(state, player)
      const options = full.length > 0 ? full : partial
      return { _tag: "Outmanoeuvre", swap: options.length === 0 ? null : pickOne(options, random) }
    }
  }
  throw new Error(`No random choice for ${kind}`)
}

/** A random legal intent for the player whose turn it is. */
export const randomIntent = (state: GameState, random: () => number, passChance = 0.3): Intent => {
  const player = state.players[state.current]!
  if (player.hand.length === 0 || random() < passChance) return pass
  const card = pickOne(player.hand, random)
  const choice = randomChoice(state, player.id, card.kind, random)
  const preview = previewCard(state, player.id, card.id, choice)
  if (Result.isFailure(preview)) throw new Error(`Generated an illegal choice: ${preview.failure}`)
  const summonable = summonOptions(preview.success)
  return {
    _tag: "Play",
    card: card.id,
    choice,
    summon: summonable.length === 0 ? null : pickOne(summonable, random)
  }
}
