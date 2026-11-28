import { UiSchema } from "@effect/ui"
import { Faction, Pick, RegionId, RoomView, ServerMessage, StruggleRecord } from "@kid/game"
import { Schema } from "effect"
import { Draft } from "../domain/Draft.ts"

/** Short-lived animations on the map, each removed by its own timer. */
export const Fx = Schema.TaggedUnion({
  Spawn: { id: Schema.Number, region: RegionId, faction: Faction, count: Schema.Number },
  Fly: { id: Schema.Number, from: RegionId, to: RegionId, faction: Faction, delay: Schema.Number },
  Summon: { id: Schema.Number, region: RegionId, faction: Faction, player: Schema.String },
  Pulse: { id: Schema.Number, region: RegionId },
  Slots: { id: Schema.Number, a: Schema.Number, b: Schema.Number },
  Blast: { id: Schema.Number, region: RegionId, winner: Schema.NullOr(Faction) }
})
export type Fx = typeof Fx.Type

export const Toast = Schema.Struct({
  id: Schema.Number,
  text: Schema.String,
  tone: Schema.Literals(["info", "error", "turn", "action"]),
  player: Schema.NullOr(Schema.String)
})
export type Toast = typeof Toast.Type

/** Full-screen moments shown one after another. */
export const Stage = Schema.TaggedUnion({
  Struggle: { id: Schema.Number, record: StruggleRecord },
  Ending: { id: Schema.Number }
})
export type Stage = typeof Stage.Type

export const Panel = Schema.Literals(["None", "Chronicle", "Rules", "Courts"])
export type Panel = typeof Panel.Type

export const RoomModel = Schema.Struct({
  connection: Schema.Literals(["Connecting", "Open", "Reconnecting"]),
  room: Schema.NullOr(RoomView),
  you: Schema.NullOr(Schema.String),
  draft: Schema.NullOr(Draft),
  /** A card shown full size when it can't be played right now. */
  inspecting: Schema.NullOr(Schema.String),
  confirmingPass: Schema.Boolean,
  fx: Schema.Array(Fx),
  toasts: Schema.Array(Toast),
  stage: Schema.Array(Stage),
  nextId: Schema.Number,
  panel: Panel,
  startPlayer: Schema.NullOr(Schema.Number),
  shared: Schema.Boolean,
  /** The end screen was closed to look at the final board. */
  endingDismissed: Schema.Boolean
})
export type RoomModel = typeof RoomModel.Type

export const RoomMessage = UiSchema.TaggedEnum({
  OpenedSocket: {},
  ClosedSocket: {},
  ReceivedServerMessage: { message: ServerMessage },

  ExpiredFx: { id: Schema.Number },
  ExpiredToast: { id: Schema.Number },
  FinishedStage: { id: Schema.Number },
  ClickedStage: {},
  ClickedCloseEnding: {},
  ClickedShowEnding: {},

  ClickedCard: { card: Schema.String },
  ClickedCancel: {},
  ClickedBack: {},
  ClickedConfirm: {},
  ClickedPass: {},
  ClickedConfirmPass: {},
  ClickedCancelPass: {},

  ClickedRegion: { region: RegionId },
  ClickedFollower: { pick: Pick },
  ClickedSlot: { slot: Schema.Number },
  ClickedDisc: { region: RegionId },

  ClickedStart: {},
  ClickedAddAi: {},
  ChangedStartPlayer: { value: Schema.String },
  ClickedKick: { player: Schema.String },
  ClickedMoveSeat: { player: Schema.String, offset: Schema.Number },
  ClickedLeave: {},
  ClickedShare: {},
  CompletedShare: {},
  ExpiredShared: {},
  ClickedRematch: {},

  ClickedPanel: { panel: Panel },
  ClickedHome: {}
})
export type RoomMessage = typeof RoomMessage.Type

export const RoomEvents = UiSchema.TaggedEnum({ Left: {} })
