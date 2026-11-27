import { Component } from "@effect/ui"
import { Story } from "@effect/ui/testing"
import { assert, describe, it } from "@effect/vitest"
import { setupGame, viewFor, type RoomView } from "@kid/game"
import { Effect } from "effect"
import { RoomMessage } from "./RoomModel.ts"
import { RoomNoDeps, SendToRoom } from "./Room.ts"

const props = { code: "ABCDE", name: "Ada", avatar: 0 }

const room = (seed: number): RoomView => {
  const game = setupGame({
    players: [
      { id: "ada", name: "Ada" },
      { id: "bea", name: "Bea" }
    ],
    seed,
    startPlayer: 0
  })
  return {
    code: "ABCDE",
    phase: "Playing",
    hostId: "ada",
    seats: [
      { id: "ada", name: "Ada", avatar: 0 },
      { id: "bea", name: "Bea", avatar: 1 }
    ],
    online: ["ada", "bea"],
    you: "ada",
    game: viewFor(game, "ada")
  }
}

const initial = Effect.gen(function* () {
  const s = yield* Story.make(RoomNoDeps, props)
  return s
})

describe("Room", () => {
  it.effect("keeps one socket subscription per room", () =>
    Effect.gen(function* () {
      const s = yield* initial
      assert.strictEqual(s.subscriptions.length, 1)
      assert.include(s.subscriptions[0], "socket")
    })
  )

  it.effect("plays a card: tap the card, the region, a follower to summon, then confirm", () =>
    Effect.gen(function* () {
      const s = yield* initial
      const view = room(4)
      s.given({ ...s.model, room: view, you: "ada", connection: "Open" })

      s.send(RoomMessage.ClickedCard({ card: "Assemble-1" }))
      assert.strictEqual(s.model.draft?.kind, "Assemble")
      for (const region of ["Devon", "Devon", "Essex"] as const) s.send(RoomMessage.ClickedRegion({ region }))
      assert.deepStrictEqual(s.model.draft?.assemble, { Scots: "Devon", Welsh: "Devon", English: "Essex" })
      s.send(RoomMessage.ClickedFollower({ pick: { region: "Devon", faction: "Scots" } }))
      assert.deepStrictEqual(s.model.draft?.summon, { region: "Devon", faction: "Scots" })

      s.send(RoomMessage.ClickedConfirm()).expectExact(SendToRoom)
      assert.deepStrictEqual(s.pending[0]?.command.args, {
        message: {
          _tag: "Act",
          intent: {
            _tag: "Play",
            card: "Assemble-1",
            choice: { _tag: "Assemble", Scots: "Devon", Welsh: "Devon", English: "Essex" },
            summon: { region: "Devon", faction: "Scots" }
          }
        }
      })
      assert.isNull(s.model.draft)
      s.resolve(SendToRoom, Component.noop)
    })
  )

  it.effect("asks before passing, and passing sends the intent", () =>
    Effect.gen(function* () {
      const s = yield* initial
      s.given({ ...s.model, room: room(7), you: "ada", connection: "Open" })
      s.send(RoomMessage.ClickedPass())
      assert.isTrue(s.model.confirmingPass)
      s.send(RoomMessage.ClickedConfirmPass()).expectExact(SendToRoom)
      assert.deepStrictEqual(s.pending[0]?.command.args, { message: { _tag: "Act", intent: { _tag: "Pass" } } })
      s.resolve(SendToRoom, Component.noop)
    })
  )

  it.effect("only lets you inspect cards when it isn't your turn", () =>
    Effect.gen(function* () {
      const s = yield* initial
      const view = room(9)
      const theirs = { ...view, game: { ...view.game!, current: 1 } }
      s.given({ ...s.model, room: theirs, you: "ada", connection: "Open" })
      s.send(RoomMessage.ClickedCard({ card: "Negotiate" }))
      assert.isNull(s.model.draft)
      assert.strictEqual(s.model.inspecting, "Negotiate")
      s.send(RoomMessage.ClickedPass())
      assert.isFalse(s.model.confirmingPass)
    })
  )
})
