import { Schema } from "effect"
import { FactionCounts, RegionId } from "./Board.ts"
import {
  Card,
  CardKind,
  GameEvent,
  GameResult,
  GameState,
  Intent,
  LastAction,
  RegionState,
  StruggleRecord,
  TrackSlot
} from "./State.ts"

/** What one player may see of another: hands are secret and only the top discard shows. */
export const PlayerView = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  handCount: Schema.Number,
  hand: Schema.NullOr(Schema.Array(Card)),
  discardCount: Schema.Number,
  discardTop: Schema.NullOr(CardKind),
  discard: Schema.NullOr(Schema.Array(Card)),
  court: FactionCounts,
  emptiedHandAt: Schema.NullOr(Schema.Number),
  lastActionAt: Schema.NullOr(Schema.Number)
})
export type PlayerView = typeof PlayerView.Type

export const GameView = Schema.Struct({
  teams: Schema.Boolean,
  players: Schema.Array(PlayerView),
  regions: Schema.Record(RegionId, RegionState),
  supply: FactionCounts,
  track: Schema.Array(TrackSlot),
  current: Schema.Number,
  passes: Schema.Number,
  actions: Schema.Number,
  lastAction: Schema.NullOr(LastAction),
  struggles: Schema.Array(StruggleRecord),
  result: Schema.NullOr(GameResult),
  seq: Schema.Number,
  log: Schema.Array(GameEvent)
})
export type GameView = typeof GameView.Type

export const viewFor = (state: GameState, viewer: string | null): GameView => ({
  ...state,
  // Hands and discard piles stay private while the game runs and are revealed at the end.
  players: state.players.map((player) => {
    const visible = player.id === viewer || state.result !== null
    return {
      id: player.id,
      name: player.name,
      handCount: player.hand.length,
      hand: visible ? player.hand : null,
      discardCount: player.discard.length,
      discardTop: player.discard.at(-1)?.kind ?? null,
      discard: visible ? player.discard : null,
      court: player.court,
      emptiedHandAt: player.emptiedHandAt,
      lastActionAt: player.lastActionAt
    }
  })
})

/**
 * The game as seen by a player, rebuilt as a full state so the client can run
 * the same rules for previews. Other players' hidden cards become placeholders.
 */
export const stateFromView = (view: GameView): GameState => ({
  ...view,
  players: view.players.map((player) => ({
    id: player.id,
    name: player.name,
    hand:
      player.hand ??
      Array.from({ length: player.handCount }, (_, i) => ({ id: `hidden-${i}`, kind: "Assemble" as const })),
    discard: player.discard ?? [],
    court: player.court,
    emptiedHandAt: player.emptiedHandAt,
    lastActionAt: player.lastActionAt
  }))
})

export const Seat = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  avatar: Schema.Number,
  /** Absent on rooms saved before AI seats were introduced. */
  ai: Schema.optional(Schema.Boolean)
})
export type Seat = typeof Seat.Type

export const RoomPhase = Schema.Literals(["Lobby", "Playing", "Finished"])
export type RoomPhase = typeof RoomPhase.Type

export const RoomView = Schema.Struct({
  code: Schema.String,
  phase: RoomPhase,
  hostId: Schema.NullOr(Schema.String),
  seats: Schema.Array(Seat),
  online: Schema.Array(Schema.String),
  you: Schema.NullOr(Schema.String),
  game: Schema.NullOr(GameView)
})
export type RoomView = typeof RoomView.Type

export const ClientMessage = Schema.TaggedUnion({
  Join: { name: Schema.String, avatar: Schema.Number, token: Schema.NullOr(Schema.String) },
  Kick: { player: Schema.String },
  AddAi: {},
  MoveSeat: { player: Schema.String, offset: Schema.Number },
  Start: { startPlayer: Schema.NullOr(Schema.Number) },
  Act: { intent: Intent },
  Rematch: {},
  Leave: {},
  Ping: {}
})
export type ClientMessage = typeof ClientMessage.Type

export const ServerMessage = Schema.TaggedUnion({
  Welcome: { you: Schema.String, token: Schema.String },
  /** The room as the receiver sees it, with the game events that produced this snapshot. */
  Snapshot: { room: RoomView, events: Schema.Array(GameEvent) },
  Rejected: { message: Schema.String },
  Pong: {}
})
export type ServerMessage = typeof ServerMessage.Type

export const encodeClientMessage = Schema.encodeSync(Schema.fromJsonString(ClientMessage))
export const decodeClientMessage = Schema.decodeUnknownResult(Schema.fromJsonString(ClientMessage))
export const encodeServerMessage = Schema.encodeSync(Schema.fromJsonString(ServerMessage))
export const decodeServerMessage = Schema.decodeUnknownResult(Schema.fromJsonString(ServerMessage))
