import { describe, expect, it } from "@effect/vitest"
import { applyIntent, seededRandom, setupGame, type CardKind, type GameState, type RegionId } from "@kid/game"
import { apply, blankBoard, counts, randomIntent, withRegion } from "@kid/game/testing"
import { Result } from "effect"
import {
  back,
  intentOf,
  pickDisc,
  pickFollower,
  pickRegion,
  pickSlot,
  startDraft,
  stepOf,
  type Draft,
  type Step
} from "./Draft.ts"

const players = [
  { id: "a", name: "A" },
  { id: "b", name: "B" },
  { id: "c", name: "C" }
]

/** Plays a draft to the end, taking a random eligible option at every step. */
const complete = (game: GameState, you: string, draft: Draft, random: () => number): Draft => {
  let current = draft
  for (let guard = 0; guard < 12; guard++) {
    const step: Step = stepOf(game, you, current)
    const any = <A>(items: ReadonlyArray<A>): A => items[Math.floor(random() * items.length)]!
    switch (step._tag) {
      case "Ready":
        return current
      case "Region":
        current = pickRegion(current, step, any(step.eligible))
        break
      case "Slot":
        current = pickSlot(current, step, any(step.eligible))
        break
      case "Disc":
        current = pickDisc(current, step, any(step.options))
        break
      case "Follower":
      case "Summon":
        current = pickFollower(current, step, any(step.eligible))
        break
    }
  }
  throw new Error("The draft never became ready.")
}

describe("the card wizard", () => {
  it("only ever builds intents the rules accept, across thousands of random positions", () => {
    let checked = 0
    for (let seed = 1; seed <= 120; seed++) {
      const random = seededRandom(seed)
      let game = setupGame({ players: players.slice(0, 2 + (seed % 2)), seed, startPlayer: seed % 2 })
      while (game.result === null) {
        const player = game.players[game.current]!
        for (const card of player.hand) {
          const draft = complete(game, player.id, startDraft(card.id, card.kind), random)
          const intent = intentOf(game, player.id, draft)
          expect(intent).not.toBeNull()
          const result = applyIntent(game, player.id, intent!)
          if (Result.isFailure(result)) {
            throw new Error(`${card.kind} draft was rejected: ${result.failure}`)
          }
          checked += 1
        }
        game = apply(game, player.id, randomIntent(game, random, 0.3))
      }
    }
    expect(checked).toBeGreaterThan(2000)
  })

  const play = (game: GameState, kind: CardKind) => {
    const card = game.players[0]!.hand.find((candidate) => candidate.kind === kind)!
    return startDraft(card.id, card.kind)
  }

  it("walks Support through a region, then the summon", () => {
    const game = withRegion(blankBoard(), "Moray", counts(1, 0, 0))
    let draft = play(game, "ScottishSupport")
    let step = stepOf(game, "p0", draft)
    expect(step).toMatchObject({ _tag: "Region", eligible: ["Strathclyde"], count: 2 })
    draft = pickRegion(draft, step, "Devon")
    expect(draft.region).toBeNull()
    draft = pickRegion(draft, step, "Strathclyde")
    step = stepOf(game, "p0", draft)
    expect(step._tag).toBe("Summon")
    if (step._tag !== "Summon") return
    expect(step.eligible).toEqual([
      { region: "Moray", faction: "Scots" },
      { region: "Strathclyde", faction: "Scots" }
    ])
    draft = pickFollower(draft, step, { region: "Strathclyde", faction: "Scots" })
    expect(stepOf(game, "p0", draft)._tag).toBe("Ready")
    expect(intentOf(game, "p0", draft)).toEqual({
      _tag: "Play",
      card: "ScottishSupport",
      choice: { _tag: "Support", region: "Strathclyde" },
      summon: { region: "Strathclyde", faction: "Scots" }
    })
  })

  it("places Assemble one faction at a time and backs out in reverse", () => {
    const game = withRegion(blankBoard(), "Moray", counts(1, 0, 0))
    let draft = play(game, "Assemble")
    const placed: Array<RegionId> = ["Devon", "Essex", "Moray"]
    for (const [i, faction] of (["Scots", "Welsh", "English"] as const).entries()) {
      const step = stepOf(game, "p0", draft)
      expect(step).toMatchObject({ _tag: "Region", faction })
      draft = pickRegion(draft, step, placed[i]!)
    }
    expect(stepOf(game, "p0", draft)._tag).toBe("Summon")
    draft = back(draft)!
    expect(draft.assemble).toEqual({ Scots: "Devon", Welsh: "Essex", English: null })
  })

  it("tells the player when a card has no effect", () => {
    const game = withRegion(
      withRegion(blankBoard(), "Moray", counts(0, 0, 0), { _tag: "Controlled", faction: "Welsh" }),
      "Essex",
      counts(0, 0, 1)
    )
    const step = stepOf(game, "p0", play(game, "ScottishSupport"))
    expect(step).toMatchObject({ _tag: "Summon", note: expect.stringContaining("no effect") })
  })

  it("offers only bordering regions for the second half of an Outmanoeuvre", () => {
    const game = withRegion(
      withRegion(withRegion(blankBoard(), "Moray", counts(1, 0, 0)), "Strathclyde", counts(0, 2, 0)),
      "Devon",
      counts(0, 0, 2)
    )
    let draft = play(game, "Outmanoeuvre")
    let step = stepOf(game, "p0", draft)
    draft = pickFollower(draft, step, { region: "Moray", faction: "Scots" })
    step = stepOf(game, "p0", draft)
    expect(step).toMatchObject({ _tag: "Follower", eligible: [{ region: "Strathclyde", faction: "Welsh" }] })
  })
})
