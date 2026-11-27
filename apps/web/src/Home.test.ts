import { describe, expect, it } from "@effect/vitest"
import { Effect, Random } from "effect"
import { normalizeCode, rollRoomCode } from "./Home.ts"

describe("room codes", () => {
  it.effect("are always five readable capital letters", () =>
    Effect.gen(function* () {
      for (let i = 0; i < 500; i++) {
        const code = yield* rollRoomCode
        expect(code).toMatch(/^[A-HJ-NP-Z]{5}$/)
      }
    }).pipe(Random.withSeed("king"))
  )

  it("are cleaned up when typed", () => {
    expect(normalizeCode(" ab-cd1e9fg ")).toBe("ABCDEF")
  })
})
