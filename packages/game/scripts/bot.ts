// A bot that joins a room and plays random legal moves, for play-testing.
//
//   pnpm --filter @kid/game bot <ROOM> [name] [ws://localhost:5317] [delay-ms] [pass-chance]
//
// It plays through the same engine the server uses, so every move it sends is legal.
import { decodeServerMessage, encodeClientMessage, seededRandom, stateFromView, type RoomView } from "../src/index.ts"
import { randomIntent } from "../test/helpers.ts"
import { Result } from "effect"

const [code = "", name = "Bot", base = "ws://localhost:5173", delay = "900", passChance = "0.35"] =
  process.argv.slice(2)
if (!/^[A-Z]{4,6}$/.test(code)) throw new Error("Pass a room code like ABCDE.")

const random = seededRandom(Date.now() % 100000)
let you: string | null = null
let token: string | null = null
let acting = false

const connect = () => {
  const socket = new WebSocket(`${base}/api/rooms/${code}/socket`)
  socket.addEventListener("open", () =>
    socket.send(encodeClientMessage({ _tag: "Join", name, avatar: Math.floor(random() * 25), token }))
  )
  socket.addEventListener("message", (event) => {
    const decoded = decodeServerMessage(String(event.data))
    if (Result.isFailure(decoded)) return
    const message = decoded.success
    if (message._tag === "Welcome") {
      you = message.you
      token = message.token
    } else if (message._tag === "Rejected") {
      console.log(`[${name}] rejected: ${message.message}`)
      acting = false
    } else if (message._tag === "Snapshot") {
      act(socket, message.room)
    }
  })
  socket.addEventListener("close", () => setTimeout(connect, 1000))
}

const act = (socket: WebSocket, room: RoomView) => {
  const game = room.game
  if (room.phase !== "Playing" || game === null || game.result !== null) {
    acting = false
    return
  }
  if (game.players[game.current]?.id !== you || acting) return
  acting = true
  setTimeout(() => {
    const intent = randomIntent(stateFromView(game), random, Number(passChance))
    console.log(`[${name}] ${intent._tag === "Pass" ? "passes" : `plays ${intent.card}`}`)
    socket.send(encodeClientMessage({ _tag: "Act", intent }))
    acting = false
  }, Number(delay))
}

connect()
