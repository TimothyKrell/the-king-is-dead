import { Schema } from "effect"
import { Faction, FactionCounts, RegionId } from "./Board.ts"

export const CardKind = Schema.Literals([
  "ScottishSupport",
  "WelshSupport",
  "EnglishSupport",
  "Assemble",
  "Negotiate",
  "Manoeuvre",
  "Outmanoeuvre"
])
export type CardKind = typeof CardKind.Type

export const Card = Schema.Struct({ id: Schema.String, kind: CardKind })
export type Card = typeof Card.Type

/** A control disc, an instability disc, or nothing while the region is unresolved. */
export const Control = Schema.NullOr(
  Schema.TaggedUnion({
    Controlled: { faction: Faction },
    Unstable: {}
  })
)
export type Control = typeof Control.Type

export const RegionState = Schema.Struct({
  followers: FactionCounts,
  control: Control
})
export type RegionState = typeof RegionState.Type

/** One numbered space around the board and the region card dealt next to it. */
export const TrackSlot = Schema.Struct({
  region: RegionId,
  resolved: Schema.Boolean,
  /** The player whose negotiation disc sits on this card. */
  negotiatedBy: Schema.NullOr(Schema.String)
})
export type TrackSlot = typeof TrackSlot.Type

export const Player = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  hand: Schema.Array(Card),
  discard: Schema.Array(Card),
  court: FactionCounts,
  /** Action number on which the player played their last card. */
  emptiedHandAt: Schema.NullOr(Schema.Number),
  /** Action number of the player's most recent action. */
  lastActionAt: Schema.NullOr(Schema.Number)
})
export type Player = typeof Player.Type

export const Pick = Schema.Struct({ region: RegionId, faction: Faction })
export type Pick = typeof Pick.Type

/** Followers that crossed between two regions: `fromA` went to `b`, `fromB` went to `a`. */
export const SwapRecord = Schema.Struct({
  a: RegionId,
  b: RegionId,
  fromA: Schema.Array(Faction),
  fromB: Schema.Array(Faction)
})
export type SwapRecord = typeof SwapRecord.Type

export const LastAction = Schema.Struct({
  by: Schema.String,
  kind: CardKind,
  swap: Schema.NullOr(SwapRecord)
})
export type LastAction = typeof LastAction.Type

export const StruggleRecord = Schema.Struct({
  /** 1 for the first power struggle of the game, 2 for the second, … */
  number: Schema.Number,
  slot: Schema.Number,
  region: RegionId,
  counts: FactionCounts,
  /** The faction that took control, or null when the region became unstable. */
  winner: Schema.NullOr(Faction)
})
export type StruggleRecord = typeof StruggleRecord.Type

export const Standing = Schema.Struct({
  player: Schema.String,
  court: FactionCounts,
  sets: Schema.Number
})
export type Standing = typeof Standing.Type

export const GameResult = Schema.Struct({
  ending: Schema.Literals(["Coronation", "Invasion"]),
  /** Factions from most to least powerful. Empty after an invasion. */
  ranking: Schema.Array(Faction),
  regionsControlled: FactionCounts,
  winners: Schema.Array(Schema.String),
  /** How the winner was decided, for the end screen. */
  decidedBy: Schema.String,
  standings: Schema.Array(Standing)
})
export type GameResult = typeof GameResult.Type

export const CardEffect = Schema.TaggedUnion({
  Placed: { region: RegionId, faction: Faction, count: Schema.Number },
  Swapped: { swap: SwapRecord },
  /** Region cards in spaces `a` and `b` swapped places; `disc` is the card that took the negotiation disc. */
  Negotiated: { a: Schema.Number, b: Schema.Number, disc: RegionId },
  NoEffect: {}
})
export type CardEffect = typeof CardEffect.Type

export const GameEvent = Schema.TaggedUnion({
  Played: {
    seq: Schema.Number,
    player: Schema.String,
    card: CardKind,
    effects: Schema.Array(CardEffect),
    summoned: Schema.NullOr(Pick)
  },
  Passed: { seq: Schema.Number, player: Schema.String, automatic: Schema.Boolean },
  Struggle: { seq: Schema.Number, record: StruggleRecord },
  Ended: { seq: Schema.Number, result: GameResult }
})
export type GameEvent = typeof GameEvent.Type

export const GameState = Schema.Struct({
  teams: Schema.Boolean,
  players: Schema.Array(Player),
  regions: Schema.Record(RegionId, RegionState),
  supply: FactionCounts,
  track: Schema.Array(TrackSlot),
  /** Index into `players` of the player whose turn it is. */
  current: Schema.Number,
  /** Passes in a row since the last action or power struggle. */
  passes: Schema.Number,
  /** Actions taken so far in the game. */
  actions: Schema.Number,
  lastAction: Schema.NullOr(LastAction),
  struggles: Schema.Array(StruggleRecord),
  result: Schema.NullOr(GameResult),
  seq: Schema.Number,
  log: Schema.Array(GameEvent)
})
export type GameState = typeof GameState.Type

export const Choice = Schema.TaggedUnion({
  Support: { region: Schema.NullOr(RegionId) },
  Assemble: {
    Scots: Schema.NullOr(RegionId),
    Welsh: Schema.NullOr(RegionId),
    English: Schema.NullOr(RegionId)
  },
  Negotiate: {
    /** Swap the cards in spaces `a` and `b`, and put the disc on the card for region `disc`. */
    swap: Schema.NullOr(Schema.Struct({ a: Schema.Number, b: Schema.Number, disc: RegionId }))
  },
  Manoeuvre: { swap: Schema.NullOr(Schema.Struct({ a: Pick, b: Pick })) },
  Outmanoeuvre: {
    swap: Schema.NullOr(
      Schema.Struct({
        single: Pick,
        group: Schema.Struct({ region: RegionId, factions: Schema.Array(Faction) })
      })
    )
  }
})
export type Choice = typeof Choice.Type

export const Intent = Schema.TaggedUnion({
  Pass: {},
  Play: { card: Schema.String, choice: Choice, summon: Schema.NullOr(Pick) }
})
export type Intent = typeof Intent.Type
