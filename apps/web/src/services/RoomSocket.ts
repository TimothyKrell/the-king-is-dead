import { decodeServerMessage, encodeClientMessage, type ClientMessage, type ServerMessage } from "@kid/game"
import { Context, Effect, Layer, Queue, Result, Schedule, Stream } from "effect"

export type SocketEvent =
  | { readonly _tag: "Opened" }
  | { readonly _tag: "Closed" }
  | { readonly _tag: "Received"; readonly message: ServerMessage }

export interface Hello {
  readonly name: string
  readonly avatar: number
}

const tokenKey = (code: string) => `kid:token:${code}`

const PING = encodeClientMessage({ _tag: "Ping" })

/**
 * The live connection to a room's Durable Object. `connect` keeps one socket
 * open while its Stream runs, reconnecting after drops, and rejoins with the
 * room's saved token so a refresh or a flaky phone keeps the same seat.
 */
export class RoomSocket extends Context.Service<
  RoomSocket,
  {
    readonly connect: (code: string, hello: Hello) => Stream.Stream<SocketEvent>
    readonly send: (message: ClientMessage) => Effect.Effect<void>
  }
>()("kid/RoomSocket") {
  static readonly layer = Layer.sync(RoomSocket, () => {
    let current: WebSocket | null = null

    const once = (code: string, hello: Hello) =>
      Stream.callback<SocketEvent>(
        Effect.fnUntraced(function* (queue) {
          const scheme = location.protocol === "https:" ? "wss" : "ws"
          const socket = yield* Effect.acquireRelease(
            Effect.sync(() => new WebSocket(`${scheme}://${location.host}/api/rooms/${code}/socket`)),
            (opened) =>
              Effect.sync(() => {
                if (current === opened) current = null
                opened.close()
              })
          )
          socket.addEventListener("open", () => {
            current = socket
            socket.send(
              encodeClientMessage({
                _tag: "Join",
                name: hello.name,
                avatar: hello.avatar,
                token: localStorage.getItem(tokenKey(code))
              })
            )
            Queue.offerUnsafe(queue, { _tag: "Opened" })
          })
          socket.addEventListener("message", (event) => {
            if (typeof event.data !== "string") return
            const decoded = decodeServerMessage(event.data)
            if (Result.isFailure(decoded)) return
            const message = decoded.success
            if (message._tag === "Pong") return
            if (message._tag === "Welcome") localStorage.setItem(tokenKey(code), message.token)
            Queue.offerUnsafe(queue, { _tag: "Received", message })
          })
          socket.addEventListener("close", () => {
            if (current === socket) current = null
            Queue.offerUnsafe(queue, { _tag: "Closed" })
            Queue.endUnsafe(queue)
          })
          // Keeps mobile networks and proxies from closing an idle socket.
          yield* Effect.sync(() => {
            if (socket.readyState === WebSocket.OPEN) socket.send(PING)
          }).pipe(Effect.repeat(Schedule.spaced("20 seconds")), Effect.forkScoped)
        })
      )

    return {
      connect: (code, hello) => once(code, hello).pipe(Stream.repeat(Schedule.spaced("1500 millis"))),
      send: (message) =>
        Effect.sync(() => {
          if (current?.readyState === WebSocket.OPEN) current.send(encodeClientMessage(message))
        })
    }
  })
}
