import { DurableObject } from "cloudflare:workers"
import { Result } from "effect"
import {
  applyIntent,
  decodeClientMessage,
  encodeClientMessage,
  encodeServerMessage,
  initialRoom,
  stepRoom,
  viewFor,
  type ClientMessage,
  type GameEvent,
  type RoomEvent,
  type RoomRecord,
  type RoomView,
  type ServerMessage
} from "@kid/game"

export interface Env {
  readonly ROOMS: DurableObjectNamespace<GameRoom>
  readonly ASSETS: Fetcher
}

const SOCKET_PATH = /^\/api\/rooms\/([A-Za-z]{4,6})\/socket$/
const ROOM_TTL_MS = 14 * 24 * 60 * 60 * 1000
const AVATARS = 25

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    const match = SOCKET_PATH.exec(url.pathname)
    if (match !== null) {
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return new Response("Expected a WebSocket upgrade.", { status: 426 })
      }
      const code = match[1]!.toUpperCase()
      const headers = new Headers(request.headers)
      headers.set("X-Room-Code", code)
      return env.ROOMS.getByName(code).fetch(new Request(request, { headers }))
    }
    if (url.pathname.startsWith("/api/")) return new Response("Not found.", { status: 404 })
    return env.ASSETS.fetch(request)
  }
} satisfies ExportedHandler<Env>

interface Attachment {
  readonly player: string | null
}

const playerOf = (socket: WebSocket): string | null =>
  (socket.deserializeAttachment() as Attachment | null)?.player ?? null

const cleanName = (name: string): string => name.replace(/\s+/g, " ").trim().slice(0, 18) || "Noble"

const randomIndex = (size: number): number => crypto.getRandomValues(new Uint32Array(1))[0]! % size

/**
 * One room: its lobby, its game and every socket watching it. The room's
 * state lives in Durable Object storage, so the object can hibernate between
 * messages while players keep their sockets open.
 */
export class GameRoom extends DurableObject<Env> {
  private room: RoomRecord = initialRoom()
  private tokens: Record<string, string> = {}
  private code = ""

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair(encodeClientMessage({ _tag: "Ping" }), encodeServerMessage({ _tag: "Pong" }))
    )
    void ctx.blockConcurrencyWhile(async () => {
      this.room = (await ctx.storage.get<RoomRecord>("room")) ?? initialRoom()
      this.tokens = (await ctx.storage.get<Record<string, string>>("tokens")) ?? {}
      this.code = (await ctx.storage.get<string>("code")) ?? ""
    })
  }

  override async fetch(request: Request): Promise<Response> {
    const code = request.headers.get("X-Room-Code")
    if (code !== null && this.code !== code) {
      this.code = code
      await this.ctx.storage.put("code", code)
    }
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket]
    this.ctx.acceptWebSocket(server)
    server.serializeAttachment({ player: null } satisfies Attachment)
    return new Response(null, { status: 101, webSocket: client })
  }

  override async webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const decoded = decodeClientMessage(typeof raw === "string" ? raw : new TextDecoder().decode(raw))
    if (Result.isFailure(decoded))
      return this.send(socket, { _tag: "Rejected", message: "The server could not read that message." })
    await this.handle(socket, decoded.success)
  }

  override async webSocketClose(socket: WebSocket, code: number, reason: string): Promise<void> {
    try {
      socket.close(code, reason)
    } catch {
      // The socket is already closed.
    }
    this.broadcast([], socket)
  }

  override async webSocketError(socket: WebSocket): Promise<void> {
    this.broadcast([], socket)
  }

  override async alarm(): Promise<void> {
    if (this.ctx.getWebSockets().length > 0) {
      await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS)
      return
    }
    await this.ctx.storage.deleteAll()
    this.room = initialRoom()
    this.tokens = {}
  }

  private async handle(socket: WebSocket, message: ClientMessage): Promise<void> {
    const player = playerOf(socket)

    switch (message._tag) {
      case "Ping":
        return this.send(socket, { _tag: "Pong" })
      case "Join": {
        let token = message.token
        let id = token === null ? undefined : this.tokens[token]
        if (id === undefined || token === null) {
          token = crypto.randomUUID()
          id = crypto.randomUUID().slice(0, 8)
          this.tokens = { ...this.tokens, [token]: id }
          await this.ctx.storage.put("tokens", this.tokens)
        }
        socket.serializeAttachment({ player: id } satisfies Attachment)
        this.send(socket, { _tag: "Welcome", you: id, token })
        const avatar = Math.min(AVATARS - 1, Math.max(0, Math.floor(message.avatar)))
        const joined = await this.step({ type: "join", id, name: cleanName(message.name), avatar })
        if (!joined && !this.room.context.seats.some((seat) => seat.id === id)) {
          this.send(socket, {
            _tag: "Rejected",
            message:
              this.room.phase === "Lobby"
                ? "This room already has four players. You can watch."
                : "A game is already under way. You can watch."
          })
        }
        return this.broadcast([])
      }
      case "Act": {
        const game = this.room.context.game
        if (player === null || game === null || this.room.phase !== "Playing") {
          return this.send(socket, { _tag: "Rejected", message: "There is no game in progress." })
        }
        const result = applyIntent(game, player, message.intent)
        if (Result.isFailure(result)) return this.send(socket, { _tag: "Rejected", message: result.failure })
        await this.step({ type: "advanced", state: result.success.state, events: result.success.events })
        return this.broadcast(result.success.events)
      }
      case "Start": {
        if (player === null) return
        const seats = this.room.context.seats.length
        const startPlayer = message.startPlayer ?? randomIndex(Math.max(1, seats))
        const started = await this.step({
          type: "start",
          by: player,
          seed: randomIndex(2 ** 32),
          startPlayer
        })
        if (!started) {
          return this.send(socket, { _tag: "Rejected", message: "Only the host can start, with 2 to 4 players." })
        }
        return this.broadcast([])
      }
      case "Kick":
        return this.roomCommand(socket, player, (by) => ({ type: "kick", by, id: message.player }))
      case "MoveSeat":
        return this.roomCommand(socket, player, (by) => ({
          type: "moveSeat",
          by,
          id: message.player,
          offset: message.offset
        }))
      case "Leave":
        return this.roomCommand(socket, player, (id) => ({ type: "leave", id }))
      case "Rematch":
        return this.roomCommand(socket, player, (by) => ({ type: "rematch", by }))
    }
  }

  private async roomCommand(
    socket: WebSocket,
    player: string | null,
    event: (player: string) => RoomEvent
  ): Promise<void> {
    if (player === null) return
    if (!(await this.step(event(player)))) {
      return this.send(socket, { _tag: "Rejected", message: "That isn't possible right now." })
    }
    this.broadcast([])
  }

  /** Runs an event through the room machine and saves the result. */
  private async step(event: RoomEvent): Promise<boolean> {
    const next = stepRoom(this.room, event)
    if (next === null) return false
    this.room = next
    await this.ctx.storage.put("room", next)
    await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS)
    return true
  }

  private viewFor(viewer: string | null, online: ReadonlyArray<string>): RoomView {
    const { context, phase } = this.room
    const seated = viewer !== null && context.seats.some((seat) => seat.id === viewer)
    return {
      code: this.code,
      phase,
      hostId: context.hostId,
      seats: context.seats,
      online,
      you: viewer,
      game: context.game === null ? null : viewFor(context.game, seated ? viewer : null)
    }
  }

  private broadcast(events: ReadonlyArray<GameEvent>, leaving?: WebSocket): void {
    const sockets = this.ctx.getWebSockets().filter((socket) => socket !== leaving)
    const online = [...new Set(sockets.flatMap((socket) => playerOf(socket) ?? []))]
    for (const socket of sockets) {
      this.send(socket, { _tag: "Snapshot", room: this.viewFor(playerOf(socket), online), events })
    }
  }

  private send(socket: WebSocket, message: ServerMessage): void {
    try {
      socket.send(encodeServerMessage(message))
    } catch {
      // The socket closed while we were sending; its close handler tidies up.
    }
  }
}
