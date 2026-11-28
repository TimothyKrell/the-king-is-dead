import { Result } from "effect"
import { FACTIONS } from "./Board.ts"
import {
  manoeuvreOptions,
  negotiableSlots,
  openRegions,
  outmanoeuvreOptions,
  previewCard,
  summonOptions,
  SUPPORT_FACTION,
  supportRegions
} from "./Engine.ts"
import { stateFromView, type GameView } from "./Protocol.ts"
import type { CardKind, Choice, GameState, Intent } from "./State.ts"

const pickOne = <A>(items: ReadonlyArray<A>, random: () => number): A => items[Math.floor(random() * items.length)]!

/** A casual opponent: all choices come from the engine's legal option lists. */
export const randomChoice = (state: GameState, player: string, kind: CardKind, random: () => number): Choice => {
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

export const randomIntent = (state: GameState, random: () => number, passChance = 0.3): Intent => {
  const player = state.players[state.current]!
  if (player.hand.length === 0 || random() < passChance) return { _tag: "Pass" }
  const card = pickOne(player.hand, random)
  const choice = randomChoice(state, player.id, card.kind, random)
  const preview = previewCard(state, player.id, card.id, choice)
  if (Result.isFailure(preview)) throw new Error(`Generated an illegal choice: ${preview.failure}`)
  const summonable = summonOptions(preview.success)
  return { _tag: "Play", card: card.id, choice, summon: summonable.length === 0 ? null : pickOne(summonable, random) }
}

/** Accept only the acting seat's view: opponents' hands never reach the AI. */
export const aiIntent = (view: GameView, random: () => number): Intent => {
  if (view.result !== null || view.players[view.current]?.hand === null) {
    throw new Error("AI needs its own view of an ongoing game.")
  }
  return randomIntent(stateFromView(view), random)
}
