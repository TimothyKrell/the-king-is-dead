import { describe, expect, it } from "@effect/vitest"
import { initialRoom, stepRoom, type RoomEvent, type RoomRecord } from "../src/index.ts"

const step = (room: RoomRecord, event: RoomEvent): RoomRecord => {
  const next = stepRoom(room, event)
  if (next === null) throw new Error(`Room refused ${event.type}`)
  return next
}

const join = (id: string): RoomEvent => ({ type: "join", id, name: id.toUpperCase(), avatar: 1 })

const lobbyOf = (...ids: Array<string>) => ids.reduce((room, id) => step(room, join(id)), initialRoom())

describe("room lifecycle", () => {
  it("lets only the host add AI seats in the lobby, within the seat limit", () => {
    const add: RoomEvent = { type: "addAi", by: "a", id: "bot", name: "Rowan", avatar: 2 }
    expect(stepRoom(lobbyOf("a", "b"), { ...add, by: "b" })).toBeNull()
    expect(stepRoom(lobbyOf("a", "b", "c", "d"), add)).toBeNull()
    const room = step(lobbyOf("a"), add)
    expect(room.context.seats[1]?.ai).toBe(true)
    expect(stepRoom(room, add)).toBeNull()
    expect(stepRoom(room, join("bot"))).toBeNull()
    const playing = step(room, { type: "start", by: "a", seed: 1, startPlayer: 1 })
    expect(playing.context.game?.players[1]?.id).toBe("bot")
    expect(stepRoom(playing, { ...add, id: "bot2" })).toBeNull()
    expect(step(room, { type: "kick", by: "a", id: "bot" }).context.seats).toHaveLength(1)
  })

  it("never hands hosting to an AI, even after the last human leaves", () => {
    const room = step(lobbyOf("a"), { type: "addAi", by: "a", id: "bot", name: "Rowan", avatar: 2 })
    const withHuman = step(room, join("b"))
    expect(step(withHuman, { type: "leave", id: "a" }).context.hostId).toBe("b")
    const onlyAi = step(room, { type: "leave", id: "a" })
    expect(onlyAi.context.hostId).toBeNull()
    expect(step(onlyAi, join("c")).context.hostId).toBe("c")
  })

  it("makes the first player to join the host", () => {
    const room = lobbyOf("a", "b")
    expect(room.phase).toBe("Lobby")
    expect(room.context.hostId).toBe("a")
    expect(room.context.seats.map((seat) => seat.id)).toEqual(["a", "b"])
  })

  it("seats at most four players", () => {
    expect(stepRoom(lobbyOf("a", "b", "c", "d"), join("e"))).toBeNull()
  })

  it("passes the host role on when the host leaves", () => {
    expect(step(lobbyOf("a", "b"), { type: "leave", id: "a" }).context.hostId).toBe("b")
  })

  it("lets only the host start, and only with two or more players", () => {
    expect(stepRoom(lobbyOf("a"), { type: "start", by: "a", seed: 1, startPlayer: 0 })).toBeNull()
    expect(stepRoom(lobbyOf("a", "b"), { type: "start", by: "b", seed: 1, startPlayer: 0 })).toBeNull()
    const playing = step(lobbyOf("a", "b", "c"), { type: "start", by: "a", seed: 1, startPlayer: 2 })
    expect(playing.phase).toBe("Playing")
    expect(playing.context.game?.players.map((player) => player.id)).toEqual(["a", "b", "c"])
    expect(playing.context.game?.current).toBe(2)
  })

  it("lets the host reorder seats and remove players", () => {
    const room = step(lobbyOf("a", "b", "c"), { type: "moveSeat", by: "a", id: "c", offset: -1 })
    expect(room.context.seats.map((seat) => seat.id)).toEqual(["a", "c", "b"])
    expect(stepRoom(room, { type: "moveSeat", by: "b", id: "c", offset: 1 })).toBeNull()
    expect(step(room, { type: "kick", by: "a", id: "b" }).context.seats.map((seat) => seat.id)).toEqual(["a", "c"])
  })

  it("keeps newcomers out of a game in progress but lets players rejoin", () => {
    const playing = step(lobbyOf("a", "b"), { type: "start", by: "a", seed: 1, startPlayer: 0 })
    expect(stepRoom(playing, join("z"))).toBeNull()
    expect(step(playing, { type: "join", id: "b", name: "Bea", avatar: 3 }).context.seats[1]?.name).toBe("Bea")
  })

  it("finishes with the game and returns to the lobby for a rematch", () => {
    const playing = step(lobbyOf("a", "b"), { type: "start", by: "a", seed: 1, startPlayer: 0 })
    const game = playing.context.game!
    const done = step(playing, {
      type: "advanced",
      state: {
        ...game,
        result: {
          ending: "Invasion",
          ranking: [],
          regionsControlled: { Scots: 0, Welsh: 0, English: 0 },
          winners: ["a"],
          decidedBy: "test",
          standings: []
        }
      },
      events: []
    })
    expect(done.phase).toBe("Finished")
    const again = step(done, { type: "rematch", by: "b" })
    expect(again.phase).toBe("Lobby")
    expect(again.context.game).toBeNull()
    expect(again.context.seats).toHaveLength(2)
  })
})
