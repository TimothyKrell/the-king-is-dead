import { createMachine, initialTransition, isUnhandled, transition, types } from "xstate"
import { setupGame } from "./Engine.ts"
import type { RoomPhase, Seat } from "./Protocol.ts"
import type { GameEvent, GameState } from "./State.ts"

export const MAX_PLAYERS = 4
export const MIN_PLAYERS = 2

export interface RoomContext {
  readonly hostId: string | null
  readonly seats: ReadonlyArray<Seat>
  readonly game: GameState | null
}

type Join = { readonly id: string; readonly name: string; readonly avatar: number }

const rename = (context: RoomContext, event: Join): RoomContext => ({
  ...context,
  seats: context.seats.map((seat) =>
    seat.id === event.id ? { ...seat, name: event.name, avatar: event.avatar } : seat
  )
})

const withoutSeat = (context: RoomContext, id: string): RoomContext => {
  const seats = context.seats.filter((seat) => seat.id !== id)
  return {
    ...context,
    seats,
    hostId: context.hostId === id ? (seats.find((seat) => !seat.ai)?.id ?? null) : context.hostId
  }
}

/**
 * The room's lifecycle. Players gather in the lobby, the host starts a game,
 * and a finished game can return everyone to the lobby for a rematch. Game
 * rules live in the engine; the room only accepts states the engine produced.
 */
export const roomMachine = createMachine({
  id: "room",
  schemas: {
    context: types<RoomContext>(),
    events: {
      join: types<Join>(),
      addAi: types<Join & { readonly by: string }>(),
      leave: types<{ readonly id: string }>(),
      kick: types<{ readonly by: string; readonly id: string }>(),
      moveSeat: types<{ readonly by: string; readonly id: string; readonly offset: number }>(),
      start: types<{ readonly by: string; readonly seed: number; readonly startPlayer: number }>(),
      advanced: types<{ readonly state: GameState; readonly events: ReadonlyArray<GameEvent> }>(),
      rematch: types<{ readonly by: string }>()
    }
  },
  context: { hostId: null, seats: [], game: null } as RoomContext,
  initial: "lobby",
  states: {
    lobby: {
      on: {
        join: ({ context, event }) => {
          if (context.seats.some((seat) => seat.id === event.id && seat.ai)) return undefined
          if (context.seats.some((seat) => seat.id === event.id)) return { context: rename(context, event) }
          if (context.seats.length >= MAX_PLAYERS) return undefined
          const seat = { id: event.id, name: event.name, avatar: event.avatar }
          return {
            context: { ...context, seats: [...context.seats, seat], hostId: context.hostId ?? event.id }
          }
        },
        addAi: ({ context, event }) => {
          if (
            event.by !== context.hostId ||
            context.seats.length >= MAX_PLAYERS ||
            context.seats.some((seat) => seat.id === event.id)
          )
            return undefined
          return {
            context: {
              ...context,
              seats: [
                ...context.seats,
                {
                  id: event.id,
                  name: event.name,
                  avatar: event.avatar,
                  ai: true
                }
              ]
            }
          }
        },
        leave: ({ context, event }) =>
          context.seats.some((seat) => seat.id === event.id) ? { context: withoutSeat(context, event.id) } : undefined,
        kick: ({ context, event }) =>
          event.by === context.hostId && event.id !== event.by
            ? { context: withoutSeat(context, event.id) }
            : undefined,
        moveSeat: ({ context, event }) => {
          if (event.by !== context.hostId) return undefined
          const from = context.seats.findIndex((seat) => seat.id === event.id)
          const to = from + event.offset
          if (from < 0 || to < 0 || to >= context.seats.length) return undefined
          const seats = [...context.seats]
          const [moved] = seats.splice(from, 1)
          seats.splice(to, 0, moved!)
          return { context: { ...context, seats } }
        },
        start: ({ context, event }) => {
          if (event.by !== context.hostId) return undefined
          if (context.seats.length < MIN_PLAYERS || context.seats.length > MAX_PLAYERS) return undefined
          const game = setupGame({
            players: context.seats.map((seat) => ({ id: seat.id, name: seat.name })),
            seed: event.seed,
            startPlayer: event.startPlayer
          })
          return { target: "playing", context: { ...context, game } }
        }
      }
    },
    playing: {
      on: {
        join: ({ context, event }) =>
          context.seats.some((seat) => seat.id === event.id) ? { context: rename(context, event) } : undefined,
        advanced: ({ context, event }) =>
          event.state.result === null
            ? { context: { ...context, game: event.state } }
            : { target: "finished", context: { ...context, game: event.state } }
      }
    },
    finished: {
      on: {
        join: ({ context, event }) =>
          context.seats.some((seat) => seat.id === event.id) ? { context: rename(context, event) } : undefined,
        rematch: ({ context, event }) =>
          context.seats.some((seat) => seat.id === event.by)
            ? { target: "lobby", context: { ...context, game: null } }
            : undefined
      }
    }
  }
})

export type RoomEvent = Parameters<typeof transition<typeof roomMachine>>[2]
type RoomSnapshot = ReturnType<typeof initialTransition<typeof roomMachine>>[0]

/** The part of a room worth persisting: where it is in its lifecycle and its context. */
export interface RoomRecord {
  readonly phase: RoomPhase
  readonly context: RoomContext
}

const PHASE_OF = { lobby: "Lobby", playing: "Playing", finished: "Finished" } as const
const VALUE_OF = { Lobby: "lobby", Playing: "playing", Finished: "finished" } as const

export const initialRoom = (): RoomRecord => {
  const [snapshot] = initialTransition(roomMachine)
  return toRecord(snapshot)
}

const toRecord = (snapshot: RoomSnapshot): RoomRecord => ({
  phase: PHASE_OF[snapshot.value as keyof typeof PHASE_OF],
  context: snapshot.context
})

/** Runs one event through the room machine. Returns null when the room refuses it. */
export const stepRoom = (record: RoomRecord, event: RoomEvent): RoomRecord | null => {
  const snapshot = roomMachine.resolveState({
    value: VALUE_OF[record.phase],
    context: record.context
  }) as RoomSnapshot
  const result = transition(roomMachine, snapshot, event)
  return isUnhandled(snapshot, result) ? null : toRecord(result[0])
}
