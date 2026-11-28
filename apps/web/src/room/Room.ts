import { Command, Component, Subscription } from "@effect/ui"
import { Html } from "@effect/ui/html"
import {
  ClientMessage,
  REGIONS,
  stateFromView,
  total,
  type GameState,
  type GameView,
  type RegionId,
  type RoomView
} from "@kid/game"
import { Duration, Effect, Layer, Schema, Stream } from "effect"
import {
  back,
  intentOf,
  pickDisc,
  pickFollower,
  pickRegion,
  pickSlot,
  previewOf,
  startDraft,
  stepOf,
  type Draft,
  type Step
} from "../domain/Draft.ts"
import { RoomSocket } from "../services/RoomSocket.ts"
import { DURATION, feedbackFor, fxDuration } from "./Feedback.ts"
import { RoomEvents, RoomMessage, RoomModel, type Stage } from "./RoomModel.ts"
import { BoardView, type Board } from "./views/Board.ts"
import { HandDock } from "./views/Hand.ts"
import { Players, Supply, TopBar, Track, TurnBanner } from "./views/Hud.ts"
import { LobbyView } from "./views/Lobby.ts"
import { PanelView, StageView, Toasts } from "./views/Overlays.ts"

export class SendToRoom extends Command.Service<SendToRoom>()("room/SendToRoom", {
  args: { message: ClientMessage }
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const socket = yield* RoomSocket
      return ({ message }) => socket.send(message)
    })
  )
}

const WaitForFx = Command.make("WaitForFx", { args: { id: Schema.Number, ms: Schema.Number } }, ({ id, ms }) =>
  Effect.sleep(Duration.millis(ms)).pipe(Effect.as(RoomMessage.ExpiredFx({ id })))
)

const WaitForToast = Command.make("WaitForToast", { args: { id: Schema.Number, ms: Schema.Number } }, ({ id, ms }) =>
  Effect.sleep(Duration.millis(ms)).pipe(Effect.as(RoomMessage.ExpiredToast({ id })))
)

const WaitForStage = Command.make("WaitForStage", { args: { id: Schema.Number, ms: Schema.Number } }, ({ id, ms }) =>
  Effect.sleep(Duration.millis(ms)).pipe(Effect.as(RoomMessage.FinishedStage({ id })))
)

const WaitForShareNotice = Command.make("WaitForShareNotice", {}, () =>
  Effect.sleep(Duration.seconds(2)).pipe(Effect.as(RoomMessage.ExpiredShared()))
)

const ShareInvite = Command.make("ShareInvite", { args: { code: Schema.String } }, ({ code }) =>
  Effect.promise(async () => {
    const url = `${location.origin}/r/${code}`
    const data = { title: "The King is Dead", text: `Join my game of The King is Dead. Room ${code}.`, url }
    try {
      if (navigator.share !== undefined && matchMedia("(pointer: coarse)").matches) await navigator.share(data)
      else await navigator.clipboard.writeText(url)
    } catch {
      // The player closed the share sheet or the clipboard was unavailable.
    }
  }).pipe(Effect.as(RoomMessage.CompletedShare()))
)

const Buzz = Command.make("Buzz", {}, () =>
  Effect.sync(() => {
    navigator.vibrate?.([40, 60, 40])
  })
)

const roomSocket = (code: string, name: string, avatar: number) =>
  Stream.unwrap(RoomSocket.use((socket) => Effect.succeed(socket.connect(code, { name, avatar })))).pipe(
    Stream.map((event) =>
      event._tag === "Opened"
        ? RoomMessage.OpenedSocket()
        : event._tag === "Closed"
          ? RoomMessage.ClosedSocket()
          : RoomMessage.ReceivedServerMessage({ message: event.message })
    )
  )

const myTurn = (room: RoomView | null, you: string | null): boolean =>
  room?.phase === "Playing" &&
  room.game !== null &&
  room.game.result === null &&
  room.game.players[room.game.current]?.id === you

interface Derived {
  readonly game: GameState
  readonly step: Step | null
}

/** The engine's view of the game and, while a card is being prepared, its current step. */
const derive = (game: GameView, you: string | null, draft: Draft | null): Derived => {
  const state = stateFromView(game)
  return { game: state, step: draft === null || you === null ? null : stepOf(state, you, draft) }
}

const RoomDef = Html.component({
  name: "Room",
  props: Schema.Struct({ code: Schema.String, name: Schema.String, avatar: Schema.Number }),
  model: RoomModel,
  message: RoomMessage,
  events: RoomEvents
})

const stageTimer = (stage: Stage | undefined) =>
  stage?._tag === "Struggle" ? [WaitForStage.make({ id: stage.id, ms: DURATION.Struggle })] : []

const receivedServerMessage = RoomDef.update("ReceivedServerMessage", ($, { message }) => {
  switch (message._tag) {
    case "Pong":
      return $.model
    case "Welcome":
      return $.evolve({ you: message.you })
    case "Rejected": {
      const id = $.model.nextId
      return $.evolve({
        nextId: id + 1,
        toasts: (toasts) => [...toasts, { id, text: message.message, tone: "error", player: null }]
      }).run(WaitForToast.make({ id, ms: DURATION.toast + 800 }))
    }
    case "Snapshot": {
      const room = message.room
      const you = room.you
      const game = room.game
      const feedback =
        game === null
          ? { fx: [], toasts: [], stage: [], nextId: $.model.nextId }
          : feedbackFor(message.events, game, you, $.model.nextId)
      let nextId = feedback.nextId
      const turnNow = myTurn(room, you) && !myTurn($.model.room, $.model.you)
      const turnToast = turnNow ? [{ id: nextId++, text: "Your turn!", tone: "turn" as const, player: you }] : []
      const toasts = [...feedback.toasts, ...turnToast]
      const reset = room.phase === "Lobby"
      const stage = reset ? [] : [...$.model.stage, ...feedback.stage]
      const startStage = $.model.stage.length === 0 ? stageTimer(stage[0]) : []
      const keepDraft = message.events.length === 0 && myTurn(room, you)
      const me = game?.players.find((player) => player.id === you)
      return $.evolve({
        room,
        you,
        nextId,
        draft: (draft) => (keepDraft ? draft : null),
        confirmingPass: (confirming) => confirming && keepDraft,
        inspecting: (card) => (me?.hand?.some((candidate) => candidate.id === card) === true ? card : null),
        fx: (fx) => (reset ? [] : [...fx, ...feedback.fx]),
        toasts: (current) => [...current, ...toasts].slice(-6),
        stage,
        endingDismissed: (dismissed) =>
          feedback.stage.some((item) => item._tag === "Ending") || reset ? false : dismissed,
        panel: (panel) => (reset ? "None" : panel)
      }).run(
        ...feedback.fx.map((fx) => WaitForFx.make({ id: fx.id, ms: fxDuration(fx) })),
        ...toasts.map((toast) =>
          WaitForToast.make({ id: toast.id, ms: toast.tone === "turn" ? DURATION.turnToast : DURATION.toast })
        ),
        ...startStage,
        ...(turnNow ? [Buzz.make().pipe(Command.asNoop)] : [])
      )
    }
  }
})

const finishStage = RoomDef.update(($) => {
  const rest = $.model.stage.slice(1)
  return $.evolve({ stage: rest }).run(...stageTimer(rest[0]))
})

const withDraft = ($: { readonly model: RoomModel }, change: (draft: Draft, step: Step) => Draft): RoomModel => {
  const { room, you, draft } = $.model
  if (room?.game == null || you === null || draft === null) return $.model
  const { step } = derive(room.game, you, draft)
  return step === null ? $.model : { ...$.model, draft: change(draft, step) }
}

const send = (message: ClientMessage) => SendToRoom.make({ message })

export const RoomNoDeps = RoomDef.make({
  init: () => ({
    connection: "Connecting" as const,
    room: null,
    you: null,
    draft: null,
    inspecting: null,
    confirmingPass: false,
    fx: [],
    toasts: [],
    stage: [],
    nextId: 1,
    panel: "None" as const,
    startPlayer: null,
    shared: false,
    endingDismissed: false
  }),
  update: {
    OpenedSocket: ($) => $.evolve({ connection: "Open" }),
    ClosedSocket: ($) => $.evolve({ connection: "Reconnecting" }),
    ReceivedServerMessage: receivedServerMessage,

    ExpiredFx: ($, { id }) => $.evolve({ fx: (fx) => fx.filter((item) => item.id !== id) }),
    ExpiredToast: ($, { id }) => $.evolve({ toasts: (toasts) => toasts.filter((item) => item.id !== id) }),
    FinishedStage: ($, { id }) => ($.model.stage[0]?.id === id ? $.combine(finishStage) : $.model),
    ClickedStage: ($) => ($.model.stage[0]?._tag === "Struggle" ? $.combine(finishStage) : $.model),
    ClickedCloseEnding: ($) =>
      $.evolve({ endingDismissed: true, stage: (stage) => stage.filter((item) => item._tag !== "Ending") }),
    ClickedShowEnding: ($) => $.evolve({ endingDismissed: false }),

    ClickedCard: ($, { card }) => {
      const { room, you, draft } = $.model
      const me = room?.game?.players.find((player) => player.id === you)
      const chosen = me?.hand?.find((candidate) => candidate.id === card)
      if (chosen === undefined) return $.model
      if (!myTurn(room, you)) {
        return $.evolve({ inspecting: (current) => (current === card ? null : card) })
      }
      if (draft?.card === card) return $.evolve({ draft: null })
      return $.evolve({ draft: startDraft(chosen.id, chosen.kind), inspecting: null, confirmingPass: false })
    },
    ClickedCancel: ($) => $.evolve({ draft: null, inspecting: null }),
    ClickedBack: ($) => $.evolve({ draft: (draft) => (draft === null ? null : back(draft)) }),
    ClickedConfirm: ($) => {
      const { room, you, draft } = $.model
      if (room?.game == null || you === null || draft === null || !myTurn(room, you)) return $.model
      const intent = intentOf(stateFromView(room.game), you, draft)
      if (intent === null) return $.model
      return $.evolve({ draft: null }).run(send({ _tag: "Act", intent }))
    },
    ClickedPass: ($) =>
      myTurn($.model.room, $.model.you) ? $.evolve({ confirmingPass: true, draft: null, inspecting: null }) : $.model,
    ClickedConfirmPass: ($) =>
      myTurn($.model.room, $.model.you)
        ? $.evolve({ confirmingPass: false }).run(send({ _tag: "Act", intent: { _tag: "Pass" } }))
        : $.evolve({ confirmingPass: false }),
    ClickedCancelPass: ($) => $.evolve({ confirmingPass: false }),

    ClickedRegion: ($, { region }) => withDraft($, (draft, step) => pickRegion(draft, step, region)),
    ClickedFollower: ($, { pick }) => withDraft($, (draft, step) => pickFollower(draft, step, pick)),
    ClickedSlot: ($, { slot }) => withDraft($, (draft, step) => pickSlot(draft, step, slot)),
    ClickedDisc: ($, { region }) => withDraft($, (draft, step) => pickDisc(draft, step, region)),

    ClickedStart: ($) => $.run(send({ _tag: "Start", startPlayer: $.model.startPlayer })),
    ClickedAddAi: ($) => $.run(send({ _tag: "AddAi" })),
    ChangedStartPlayer: ($, { value }) => $.evolve({ startPlayer: value === "random" ? null : Number(value) }),
    ClickedKick: ($, { player }) => $.run(send({ _tag: "Kick", player })),
    ClickedMoveSeat: ($, { player, offset }) => $.run(send({ _tag: "MoveSeat", player, offset })),
    ClickedLeave: ($) => $.run(send({ _tag: "Leave" })),
    ClickedShare: ($) => $.run(ShareInvite.make({ code: $.props.code })),
    CompletedShare: ($) => $.evolve({ shared: true }).run(WaitForShareNotice.make()),
    ExpiredShared: ($) => $.evolve({ shared: false }),
    ClickedRematch: ($) => $.run(send({ _tag: "Rematch" })),

    ClickedPanel: ($, { panel }) => $.evolve({ panel }),
    ClickedHome: ($) =>
      $.model.room?.phase === "Lobby"
        ? $.run(send({ _tag: "Leave" })).emit(RoomEvents.Left())
        : $.emit(RoomEvents.Left())
  },
  subscriptions: ({ props }) => [
    Subscription.make("socket", [props.code, props.name, props.avatar], ([code, name, avatar]) =>
      roomSocket(code, name, avatar)
    )
  ],
  view: (h, model) => {
    const room = model.room
    if (room === null) {
      return h.main
        .class("connecting")
        .children(
          h.div
            .class("connecting-card")
            .children(
              h.div.class("spinner"),
              h.p.children(model.connection === "Connecting" ? `Riding to room ${h.props.code}…` : "Reconnecting…")
            )
        )
    }
    if (room.phase === "Lobby" || room.game === null) {
      return h.div
        .class("room")
        .children(TopBar(h, model, room), LobbyView(h, model, room), Toasts(h, room, model.toasts))
    }

    const game = room.game
    const { game: state, step } = derive(game, model.you, model.draft)
    const preview =
      model.draft !== null && model.you !== null && (step?._tag === "Summon" || step?._tag === "Ready")
        ? previewOf(state, model.you, model.draft)
        : null
    const board: Board = preview === null ? game : withSummon(preview, model.draft?.summon ?? null)
    const changed: ReadonlyArray<RegionId> =
      preview === null
        ? []
        : REGIONS.filter(
            (region) =>
              total(board.regions[region].followers) !== total(game.regions[region].followers) ||
              JSON.stringify(board.regions[region].followers) !== JSON.stringify(game.regions[region].followers)
          )

    return h.div.class("room", "in-game", (model.draft !== null || model.confirmingPass) && "drafting").children(
      TopBar(h, model, room),
      h.main.class("table").children(
        h.div
          .class("table-top")
          .children(TurnBanner(h, room, game, model.you), Track(h, board, step, model.draft, model.fx)),
        h.div.class("table-main").children(
          h.div.class("board-column").children(
            Supply(h, board),
            preview !== null && h.div.class("preview-note").children("Preview: the board after your card"),
            BoardView(h, {
              board,
              step,
              draft: model.draft,
              fx: model.fx,
              changed,
              previewing: preview !== null
            })
          ),
          Players(h, room, game, model.you)
        )
      ),
      HandDock(h, model, game, step),
      Toasts(h, room, model.toasts),
      game.result !== null &&
        model.endingDismissed &&
        h.button
          .class("btn btn-gold show-results")
          .attrs({ type: "button" })
          .on("click", RoomMessage.ClickedShowEnding())
          .children("Results"),
      StageView(h, model, room, game),
      PanelView(h, model, room, game)
    )
  }
})

const withSummon = (state: GameState, summon: Draft["summon"]): GameState =>
  summon === null
    ? state
    : {
        ...state,
        regions: {
          ...state.regions,
          [summon.region]: {
            ...state.regions[summon.region],
            followers: {
              ...state.regions[summon.region].followers,
              [summon.faction]: state.regions[summon.region].followers[summon.faction] - 1
            }
          }
        }
      }

// One socket per room screen, shared by the subscription and every send.
export const Room = RoomNoDeps.pipe(Component.provide(SendToRoom.layer.pipe(Layer.provideMerge(RoomSocket.layer))))
