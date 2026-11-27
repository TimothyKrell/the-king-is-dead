import type { GameEvent, GameView } from "@kid/game"
import { aFollower, CARD_INFO } from "../domain/Text.ts"
import type { Fx, Stage, Toast } from "./RoomModel.ts"

export interface Feedback {
  readonly fx: ReadonlyArray<Fx>
  readonly toasts: ReadonlyArray<Toast>
  readonly stage: ReadonlyArray<Stage>
  readonly nextId: number
}

/** How long each kind of feedback stays up, in milliseconds. */
export const DURATION = {
  Spawn: 1400,
  Fly: 1500,
  Summon: 1700,
  Pulse: 1800,
  Slots: 1600,
  Blast: 2600,
  toast: 3200,
  Struggle: 3600,
  turnToast: 2400
} as const

export const fxDuration = (fx: Fx): number => DURATION[fx._tag] + (fx._tag === "Fly" ? fx.delay : 0)

/**
 * Turns what just happened into animations, a caption and, for power
 * struggles and the end of the game, a full-screen moment.
 */
export const feedbackFor = (
  events: ReadonlyArray<GameEvent>,
  game: GameView,
  you: string | null,
  startId: number
): Feedback => {
  let nextId = startId
  const id = () => nextId++
  const fx: Array<Fx> = []
  const toasts: Array<Toast> = []
  const stage: Array<Stage> = []
  const name = (player: string) =>
    player === you ? "You" : (game.players.find((candidate) => candidate.id === player)?.name ?? "Someone")

  for (const event of events) {
    switch (event._tag) {
      case "Played": {
        const card = CARD_INFO[event.card].name
        toasts.push({ id: id(), text: `${name(event.player)} played ${card}`, tone: "action", player: event.player })
        for (const effect of event.effects) {
          if (effect._tag === "Placed") {
            fx.push({ id: id(), _tag: "Spawn", region: effect.region, faction: effect.faction, count: effect.count })
          } else if (effect._tag === "Swapped") {
            const { a, b, fromA, fromB } = effect.swap
            fromA.forEach((faction, i) => fx.push({ id: id(), _tag: "Fly", from: a, to: b, faction, delay: i * 180 }))
            fromB.forEach((faction, i) =>
              fx.push({ id: id(), _tag: "Fly", from: b, to: a, faction, delay: i * 180 + 90 })
            )
            fx.push({ id: id(), _tag: "Pulse", region: a }, { id: id(), _tag: "Pulse", region: b })
          } else if (effect._tag === "Negotiated") {
            fx.push({ id: id(), _tag: "Slots", a: effect.a, b: effect.b })
          }
        }
        if (event.summoned !== null) {
          fx.push({
            id: id(),
            _tag: "Summon",
            region: event.summoned.region,
            faction: event.summoned.faction,
            player: event.player
          })
          toasts.push({
            id: id(),
            text: `${name(event.player)} summoned ${aFollower(event.summoned.faction)} from ${event.summoned.region}`,
            tone: "info",
            player: event.player
          })
        }
        break
      }
      case "Passed":
        toasts.push({
          id: id(),
          text: event.automatic ? `${name(event.player)} has no cards and passes` : `${name(event.player)} passed`,
          tone: "info",
          player: event.player
        })
        break
      case "Struggle":
        stage.push({ id: id(), _tag: "Struggle", record: event.record })
        fx.push({ id: id(), _tag: "Blast", region: event.record.region, winner: event.record.winner })
        break
      case "Ended":
        stage.push({ id: id(), _tag: "Ending" })
        break
    }
  }
  return { fx, toasts, stage, nextId }
}
