import {
  CardKind,
  FACTIONS,
  manoeuvreOptions,
  negotiableSlots,
  openRegions,
  outmanoeuvreOptions,
  Pick,
  previewCard,
  RegionId,
  summonOptions,
  SUPPORT_FACTION,
  supportRegions,
  type Choice,
  type Faction,
  type GameState,
  type Intent
} from "@kid/game"
import { Result, Schema } from "effect"
import { FACTION_NAME } from "./Text.ts"

/** A card the player is preparing to play: the choices made so far. */
export const Draft = Schema.Struct({
  card: Schema.String,
  kind: CardKind,
  region: Schema.NullOr(RegionId),
  assemble: Schema.Struct({
    Scots: Schema.NullOr(RegionId),
    Welsh: Schema.NullOr(RegionId),
    English: Schema.NullOr(RegionId)
  }),
  slots: Schema.Array(Schema.Number),
  disc: Schema.NullOr(RegionId),
  picks: Schema.Array(Pick),
  summon: Schema.NullOr(Pick),
  /** The summon step was reached with nobody left to summon. */
  summonSkipped: Schema.Boolean
})
export type Draft = typeof Draft.Type

export const startDraft = (card: string, kind: CardKind): Draft => ({
  card,
  kind,
  region: null,
  assemble: { Scots: null, Welsh: null, English: null },
  slots: [],
  disc: null,
  picks: [],
  summon: null,
  summonSkipped: false
})

export type Step =
  | {
      readonly _tag: "Region"
      readonly prompt: string
      readonly eligible: ReadonlyArray<RegionId>
      readonly faction: Faction
      readonly count: number
    }
  | { readonly _tag: "Slot"; readonly prompt: string; readonly eligible: ReadonlyArray<number> }
  | { readonly _tag: "Disc"; readonly prompt: string; readonly options: ReadonlyArray<RegionId> }
  | { readonly _tag: "Follower"; readonly prompt: string; readonly eligible: ReadonlyArray<Pick> }
  | {
      readonly _tag: "Summon"
      readonly prompt: string
      readonly eligible: ReadonlyArray<Pick>
      readonly note: string | null
    }
  | { readonly _tag: "Ready"; readonly note: string | null }

const samePick = (a: Pick, b: Pick) => a.region === b.region && a.faction === b.faction

const unique = (picks: ReadonlyArray<Pick>): ReadonlyArray<Pick> =>
  picks.filter((pick, i) => picks.findIndex((other) => samePick(other, pick)) === i)

const assembleNeeds = (game: GameState): ReadonlyArray<Faction> =>
  openRegions(game).length === 0 ? [] : FACTIONS.filter((faction) => game.supply[faction] > 0)

/** The card's choice once every decision is made, or null while one is pending. */
export const choiceOf = (game: GameState, you: string, draft: Draft): Choice | null => {
  const supported = SUPPORT_FACTION[draft.kind]
  if (supported !== undefined) {
    const possible = game.supply[supported] > 0 && supportRegions(game, supported).length > 0
    if (!possible) return { _tag: "Support", region: null }
    return draft.region === null ? null : { _tag: "Support", region: draft.region }
  }
  switch (draft.kind) {
    case "Assemble": {
      const needs = assembleNeeds(game)
      if (needs.some((faction) => draft.assemble[faction] === null)) return null
      const target = (faction: Faction) => (needs.includes(faction) ? draft.assemble[faction] : null)
      return { _tag: "Assemble", Scots: target("Scots"), Welsh: target("Welsh"), English: target("English") }
    }
    case "Negotiate": {
      if (negotiableSlots(game).length < 2) return { _tag: "Negotiate", swap: null }
      const [a, b] = draft.slots
      return a === undefined || b === undefined || draft.disc === null
        ? null
        : { _tag: "Negotiate", swap: { a, b, disc: draft.disc } }
    }
    case "Manoeuvre": {
      if (manoeuvreOptions(game, you).length === 0) return { _tag: "Manoeuvre", swap: null }
      const [a, b] = draft.picks
      return a === undefined || b === undefined ? null : { _tag: "Manoeuvre", swap: { a, b } }
    }
    case "Outmanoeuvre": {
      const { full, partial } = outmanoeuvreOptions(game, you)
      const [single, first, second] = draft.picks
      if (full.length > 0) {
        return single === undefined || first === undefined || second === undefined
          ? null
          : {
              _tag: "Outmanoeuvre",
              swap: { single, group: { region: first.region, factions: [first.faction, second.faction] } }
            }
      }
      if (partial.length > 0) {
        return single === undefined || first === undefined
          ? null
          : { _tag: "Outmanoeuvre", swap: { single, group: { region: first.region, factions: [first.faction] } } }
      }
      return { _tag: "Outmanoeuvre", swap: null }
    }
    default:
      return null
  }
}

const NO_EFFECT = "This card has no effect right now, but you still summon a follower."

const effectStep = (game: GameState, you: string, draft: Draft): Step | null => {
  const supported = SUPPORT_FACTION[draft.kind]
  if (supported !== undefined) {
    const eligible = supportRegions(game, supported)
    const count = Math.min(2, game.supply[supported])
    if (count === 0 || eligible.length === 0 || draft.region !== null) return null
    return {
      _tag: "Region",
      prompt: `Choose a region for ${count === 2 ? "two" : "one"} ${FACTION_NAME[supported].adjective} ${count === 2 ? "followers" : "follower"}.`,
      eligible,
      faction: supported,
      count
    }
  }
  switch (draft.kind) {
    case "Assemble": {
      const faction = assembleNeeds(game).find((need) => draft.assemble[need] === null)
      if (faction === undefined) return null
      return {
        _tag: "Region",
        prompt: `Place the ${FACTION_NAME[faction].adjective} follower in any open region.`,
        eligible: openRegions(game),
        faction,
        count: 1
      }
    }
    case "Negotiate": {
      const eligible = negotiableSlots(game)
      if (eligible.length < 2) return null
      if (draft.slots.length < 2) {
        return {
          _tag: "Slot",
          prompt:
            draft.slots.length === 0
              ? "Tap a face-up region card on the struggle track to move it."
              : "Tap the card to swap it with.",
          eligible: eligible.filter((slot) => !draft.slots.includes(slot))
        }
      }
      if (draft.disc === null) {
        const [a, b] = draft.slots as [number, number]
        return {
          _tag: "Disc",
          prompt: "Seal one of them with your negotiation disc. That card can't be moved again.",
          options: [game.track[a]!.region, game.track[b]!.region]
        }
      }
      return null
    }
    case "Manoeuvre": {
      const options = manoeuvreOptions(game, you)
      if (options.length === 0 || draft.picks.length >= 2) return null
      const [first] = draft.picks
      if (first === undefined) {
        return {
          _tag: "Follower",
          prompt: "Pick a follower to move.",
          eligible: unique(options.flatMap((option) => [option.a, option.b]))
        }
      }
      return {
        _tag: "Follower",
        prompt: "Pick a follower in another region to trade places with it.",
        eligible: unique(
          options.flatMap((option) =>
            samePick(option.a, first) ? [option.b] : samePick(option.b, first) ? [option.a] : []
          )
        )
      }
    }
    case "Outmanoeuvre": {
      const { full, partial } = outmanoeuvreOptions(game, you)
      const [single, first] = draft.picks
      if (full.length > 0) {
        if (single === undefined) {
          return {
            _tag: "Follower",
            prompt: "Pick the one follower that will trade places with two.",
            eligible: unique(full.map((option) => option.single))
          }
        }
        const mine = full.filter((option) => samePick(option.single, single))
        if (first === undefined) {
          return {
            _tag: "Follower",
            prompt: "Pick the first of two followers in a bordering region.",
            eligible: unique(
              mine.flatMap((option) =>
                option.group.factions.map((faction) => ({ region: option.group.region, faction }))
              )
            )
          }
        }
        if (draft.picks.length >= 3) return null
        return {
          _tag: "Follower",
          prompt: `Pick the second follower in ${first.region}.`,
          eligible: unique(
            mine.flatMap((option) => {
              if (option.group.region !== first.region) return []
              const index = option.group.factions.indexOf(first.faction)
              if (index < 0) return []
              const rest = option.group.factions.filter((_, i) => i !== index)
              return rest.map((faction) => ({ region: first.region, faction }))
            })
          )
        }
      }
      if (partial.length === 0 || draft.picks.length >= 2) return null
      const pairs = partial.map(
        (option) => [option.single, { region: option.group.region, faction: option.group.factions[0]! }] as const
      )
      if (single === undefined) {
        return {
          _tag: "Follower",
          prompt: "No one-for-two swap is possible. Pick a follower to swap one for one with a bordering region.",
          eligible: unique(pairs.flatMap(([a, b]) => [a, b]))
        }
      }
      return {
        _tag: "Follower",
        prompt: "Pick a follower in a bordering region to trade places with it.",
        eligible: unique(pairs.flatMap(([a, b]) => (samePick(a, single) ? [b] : samePick(b, single) ? [a] : [])))
      }
    }
    default:
      return null
  }
}

/** The board once the card's effect resolves, before the summon. */
export const previewOf = (game: GameState, you: string, draft: Draft): GameState | null => {
  const choice = choiceOf(game, you, draft)
  if (choice === null) return null
  const preview = previewCard(game, you, draft.card, choice)
  return Result.isSuccess(preview) ? preview.success : null
}

export const stepOf = (game: GameState, you: string, draft: Draft): Step => {
  const pending = effectStep(game, you, draft)
  if (pending !== null) return pending
  const preview = previewOf(game, you, draft)
  const choice = choiceOf(game, you, draft)
  const note = choice !== null && isNoEffect(choice) ? NO_EFFECT : null
  if (preview === null) return { _tag: "Ready", note: "Something went wrong with this card. Cancel and try again." }
  if (draft.summon === null) {
    const eligible = summonOptions(preview)
    if (eligible.length > 0) {
      return { _tag: "Summon", prompt: "Summon any follower from the board to your court.", eligible, note }
    }
  }
  return { _tag: "Ready", note }
}

const isNoEffect = (choice: Choice): boolean => {
  switch (choice._tag) {
    case "Support":
      return choice.region === null
    case "Assemble":
      return choice.Scots === null && choice.Welsh === null && choice.English === null
    default:
      return choice.swap === null
  }
}

export const intentOf = (game: GameState, you: string, draft: Draft): Intent | null => {
  const choice = choiceOf(game, you, draft)
  if (choice === null) return null
  return { _tag: "Play", card: draft.card, choice, summon: draft.summon }
}

/** Records a tap on the board or the track against the current step. */
export const pickRegion = (draft: Draft, step: Step, region: RegionId): Draft => {
  if (step._tag !== "Region" || !step.eligible.includes(region)) return draft
  return SUPPORT_FACTION[draft.kind] !== undefined
    ? { ...draft, region }
    : { ...draft, assemble: { ...draft.assemble, [step.faction]: region } }
}

export const pickFollower = (draft: Draft, step: Step, pick: Pick): Draft => {
  if (step._tag === "Summon") {
    return step.eligible.some((option) => samePick(option, pick)) ? { ...draft, summon: pick } : draft
  }
  if (step._tag !== "Follower" || !step.eligible.some((option) => samePick(option, pick))) return draft
  return { ...draft, picks: [...draft.picks, pick] }
}

export const pickSlot = (draft: Draft, step: Step, slot: number): Draft =>
  step._tag === "Slot" && step.eligible.includes(slot) ? { ...draft, slots: [...draft.slots, slot] } : draft

export const pickDisc = (draft: Draft, step: Step, region: RegionId): Draft =>
  step._tag === "Disc" && step.options.includes(region) ? { ...draft, disc: region } : draft

/** Undoes the most recent decision. Returns null when there is nothing left to undo. */
export const back = (draft: Draft): Draft | null => {
  if (draft.summon !== null) return { ...draft, summon: null }
  if (draft.disc !== null) return { ...draft, disc: null }
  if (draft.slots.length > 0) return { ...draft, slots: draft.slots.slice(0, -1) }
  if (draft.picks.length > 0) return { ...draft, picks: draft.picks.slice(0, -1) }
  if (draft.region !== null) return { ...draft, region: null }
  const placed = FACTIONS.toReversed().find((faction) => draft.assemble[faction] !== null)
  if (placed !== undefined) return { ...draft, assemble: { ...draft.assemble, [placed]: null } }
  return null
}

/** How many followers of each faction the draft will add to each region, for ghost markers. */
export const pendingPlacements = (
  game: GameState,
  draft: Draft
): ReadonlyArray<{ readonly region: RegionId; readonly faction: Faction; readonly count: number }> => {
  const supported = SUPPORT_FACTION[draft.kind]
  if (supported !== undefined) {
    return draft.region === null
      ? []
      : [{ region: draft.region, faction: supported, count: Math.min(2, game.supply[supported]) }]
  }
  if (draft.kind !== "Assemble") return []
  return FACTIONS.flatMap((faction) => {
    const region = draft.assemble[faction]
    return region === null ? [] : [{ region, faction, count: 1 }]
  })
}
