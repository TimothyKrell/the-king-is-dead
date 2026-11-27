import { describe, expect, it } from "@effect/vitest"
import {
  FACTIONS,
  instabilityCount,
  REGIONS,
  scoreCoronation,
  scoreInvasion,
  seededRandom,
  supportRegions,
  total,
  viewFor,
  type GameState
} from "../src/index.ts"
import {
  apply,
  applied,
  blankBoard,
  counts,
  followerTotal,
  newGame,
  pass,
  play,
  randomIntent,
  rejection,
  withRegion
} from "./helpers.ts"

const inOrder = (state: GameState): GameState => ({
  ...state,
  track: REGIONS.map((region) => ({ region, resolved: false, negotiatedBy: null }))
})

describe("setup", () => {
  it("deals the board, courts and hands the rulebook describes", () => {
    for (const playerCount of [2, 3, 4]) {
      for (let seed = 1; seed <= 40; seed++) {
        const game = newGame(playerCount, seed)
        expect(followerTotal(game)).toBe(playerCount === 2 ? 48 : 54)
        for (const region of REGIONS) expect(total(game.regions[region].followers)).toBe(4)
        expect(game.regions.Moray.followers.Scots).toBeGreaterThanOrEqual(2)
        expect(game.regions.Gwynedd.followers.Welsh).toBeGreaterThanOrEqual(2)
        expect(game.regions.Essex.followers.English).toBeGreaterThanOrEqual(2)
        for (const player of game.players) {
          expect(total(player.court)).toBe(2)
          expect(player.hand.map((card) => card.kind).toSorted()).toEqual([
            "Assemble",
            "Assemble",
            "EnglishSupport",
            "Manoeuvre",
            "Negotiate",
            "Outmanoeuvre",
            "ScottishSupport",
            "WelshSupport"
          ])
        }
        expect(game.track.map((slot) => slot.region).toSorted()).toEqual(REGIONS.toSorted())
        expect(game.teams).toBe(playerCount === 4)
        expect(game.passes).toBe(0)
      }
    }
  })

  it("is reproducible from its seed", () => {
    expect(newGame(3, 99)).toEqual(newGame(3, 99))
    expect(newGame(3, 99)).not.toEqual(newGame(3, 100))
  })

  it("starts with the chosen player", () => {
    expect(newGame(4, 1, 2).current).toBe(2)
  })
})

describe("Support cards", () => {
  it("place next to the home region while it is unresolved", () => {
    const board = blankBoard()
    expect(supportRegions(board, "Scots")).toEqual(["Strathclyde"])
    expect(supportRegions(board, "Welsh")).toEqual(["Lancaster", "Warwick", "Devon"])
    expect(supportRegions(board, "English")).toEqual(["Northumbria", "Warwick", "Devon"])
  })

  it("also place next to regions the faction controls", () => {
    const board = withRegion(blankBoard(), "Lancaster", counts(0, 0, 0), {
      _tag: "Controlled",
      faction: "Scots"
    })
    expect(supportRegions(board, "Scots")).toEqual(["Strathclyde", "Northumbria", "Gwynedd", "Warwick"])
  })

  it("lose the home option once home is resolved", () => {
    const board = withRegion(blankBoard(), "Moray", counts(0, 0, 0), { _tag: "Controlled", faction: "Welsh" })
    expect(supportRegions(board, "Scots")).toEqual([])
    const state = withRegion(board, "Essex", counts(0, 0, 1))
    expect(rejection(state, "p0", play("ScottishSupport", { _tag: "Support", region: "Strathclyde" }, null))).toMatch(
      /no effect/
    )
    const after = apply(
      state,
      "p0",
      play("ScottishSupport", { _tag: "Support", region: null }, { region: "Essex", faction: "English" })
    )
    expect(after.players[0]!.court.English).toBe(1)
    expect(after.supply).toEqual(state.supply)
  })

  it("place two followers in one legal region, then the player summons", () => {
    const state = blankBoard()
    const { state: after, events } = applied(
      state,
      "p0",
      play("WelshSupport", { _tag: "Support", region: "Devon" }, { region: "Devon", faction: "Welsh" })
    )
    expect(after.regions.Devon.followers).toEqual(counts(0, 1, 0))
    expect(after.players[0]!.court).toEqual(counts(0, 1, 0))
    expect(after.supply.Welsh).toBe(8)
    expect(after.players[0]!.hand).toHaveLength(7)
    expect(after.players[0]!.discard.map((card) => card.kind)).toEqual(["WelshSupport"])
    expect(after.current).toBe(1)
    expect(events[0]).toMatchObject({ _tag: "Played", card: "WelshSupport" })
  })

  it("reject regions that are not eligible", () => {
    expect(rejection(blankBoard(), "p0", play("WelshSupport", { _tag: "Support", region: "Essex" }, null))).toMatch(
      /not a legal region/
    )
  })

  it("place as many as the supply holds", () => {
    const state = { ...blankBoard(), supply: counts(1, 10, 10) }
    const after = apply(
      state,
      "p0",
      play("ScottishSupport", { _tag: "Support", region: "Strathclyde" }, { region: "Strathclyde", faction: "Scots" })
    )
    expect(after.supply.Scots).toBe(0)
    expect(after.players[0]!.court.Scots).toBe(1)
    expect(after.regions.Strathclyde.followers.Scots).toBe(0)
  })
})

describe("Assemble", () => {
  it("places one follower of each faction in any open regions", () => {
    const after = apply(
      blankBoard(),
      "p0",
      play(
        "Assemble-1",
        { _tag: "Assemble", Scots: "Devon", Welsh: "Essex", English: "Devon" },
        { region: "Essex", faction: "Welsh" }
      )
    )
    expect(after.regions.Devon.followers).toEqual(counts(1, 0, 1))
    expect(after.regions.Essex.followers).toEqual(counts(0, 0, 0))
    expect(after.players[0]!.hand.filter((card) => card.kind === "Assemble")).toHaveLength(1)
  })

  it("skips factions missing from the supply", () => {
    const state = { ...blankBoard(), supply: counts(0, 5, 5) }
    expect(
      rejection(
        state,
        "p0",
        play("Assemble-1", { _tag: "Assemble", Scots: "Devon", Welsh: "Devon", English: "Devon" }, null)
      )
    ).toMatch(/no Scots followers/)
    const after = apply(
      state,
      "p0",
      play(
        "Assemble-1",
        { _tag: "Assemble", Scots: null, Welsh: "Devon", English: "Devon" },
        { region: "Devon", faction: "Welsh" }
      )
    )
    expect(after.regions.Devon.followers).toEqual(counts(0, 0, 1))
  })

  it("cannot place into resolved regions", () => {
    const state = withRegion(blankBoard(), "Devon", counts(0, 0, 0), { _tag: "Unstable" })
    expect(
      rejection(
        state,
        "p0",
        play("Assemble-1", { _tag: "Assemble", Scots: "Devon", Welsh: "Essex", English: "Essex" }, null)
      )
    ).toMatch(/already resolved/)
  })
})

describe("summoning", () => {
  it("is required while any follower remains on the board", () => {
    const state = withRegion(blankBoard(), "Moray", counts(1, 0, 0))
    expect(rejection(state, "p0", play("ScottishSupport", { _tag: "Support", region: "Strathclyde" }, null))).toMatch(
      /summon/
    )
  })

  it("must take a follower that is actually there", () => {
    const state = withRegion(blankBoard(), "Moray", counts(1, 0, 0))
    expect(
      rejection(
        state,
        "p0",
        play(
          "Negotiate",
          { _tag: "Negotiate", swap: { a: 0, b: 1, disc: state.track[0]!.region } },
          {
            region: "Moray",
            faction: "Welsh"
          }
        )
      )
    ).toMatch(/no Welsh follower in Moray/)
  })

  it("can take a follower the action just placed", () => {
    const after = apply(
      blankBoard(),
      "p0",
      play("EnglishSupport", { _tag: "Support", region: "Warwick" }, { region: "Warwick", faction: "English" })
    )
    expect(after.regions.Warwick.followers.English).toBe(1)
  })

  it("is skipped when the board is empty", () => {
    const after = apply(
      blankBoard(),
      "p0",
      play("Negotiate", { _tag: "Negotiate", swap: { a: 0, b: 1, disc: blankBoard().track[0]!.region } }, null)
    )
    expect(total(after.players[0]!.court)).toBe(0)
  })
})

describe("Negotiate", () => {
  it("swaps two face-up region cards and marks one with a disc", () => {
    const state = inOrder(blankBoard())
    const after = apply(
      state,
      "p0",
      play("Negotiate", { _tag: "Negotiate", swap: { a: 0, b: 5, disc: "Moray" } }, null)
    )
    expect(after.track[0]).toEqual({ region: "Warwick", resolved: false, negotiatedBy: null })
    expect(after.track[5]).toEqual({ region: "Moray", resolved: false, negotiatedBy: "p0" })
  })

  it("cannot move a card with a disc or a face-down card", () => {
    let state = inOrder(blankBoard(3))
    state = apply(state, "p0", play("Negotiate", { _tag: "Negotiate", swap: { a: 0, b: 5, disc: "Moray" } }, null))
    expect(
      rejection(state, "p1", play("Negotiate", { _tag: "Negotiate", swap: { a: 5, b: 6, disc: "Devon" } }, null))
    ).toMatch(/face-up region cards without a negotiation disc/)
    const resolved = { ...state, track: state.track.map((slot, i) => (i === 1 ? { ...slot, resolved: true } : slot)) }
    expect(
      rejection(resolved, "p1", play("Negotiate", { _tag: "Negotiate", swap: { a: 1, b: 2, disc: "Lancaster" } }, null))
    ).toMatch(/face-up/)
  })

  it("puts the disc on one of the swapped cards", () => {
    const state = inOrder(blankBoard())
    expect(
      rejection(state, "p0", play("Negotiate", { _tag: "Negotiate", swap: { a: 0, b: 1, disc: "Essex" } }, null))
    ).toMatch(/one of the swapped cards/)
  })

  it("has no effect with fewer than two eligible cards", () => {
    const state = {
      ...inOrder(blankBoard()),
      track: REGIONS.map((region, i) => ({ region, resolved: i < 7, negotiatedBy: null }))
    }
    expect(
      rejection(state, "p0", play("Negotiate", { _tag: "Negotiate", swap: { a: 6, b: 7, disc: "Essex" } }, null))
    ).toMatch(/Fewer than two/)
    const after = apply(state, "p0", play("Negotiate", { _tag: "Negotiate", swap: null }, null))
    expect(after.track).toEqual(state.track)
  })
})

describe("Manoeuvre", () => {
  const board = () =>
    withRegion(
      withRegion(withRegion(blankBoard(3), "Moray", counts(1, 0, 0)), "Devon", counts(0, 1, 0)),
      "Essex",
      counts(0, 0, 3)
    )

  const swapMorayDevon = play(
    "Manoeuvre",
    { _tag: "Manoeuvre", swap: { a: { region: "Moray", faction: "Scots" }, b: { region: "Devon", faction: "Welsh" } } },
    { region: "Essex", faction: "English" }
  )
  const undo = play(
    "Manoeuvre",
    { _tag: "Manoeuvre", swap: { a: { region: "Moray", faction: "Welsh" }, b: { region: "Devon", faction: "Scots" } } },
    { region: "Essex", faction: "English" }
  )

  it("swaps one follower between any two regions", () => {
    const after = apply(board(), "p0", swapMorayDevon)
    expect(after.regions.Moray.followers).toEqual(counts(0, 1, 0))
    expect(after.regions.Devon.followers).toEqual(counts(1, 0, 0))
  })

  it("cannot be undone by the next player's Manoeuvre", () => {
    const state = apply(board(), "p0", swapMorayDevon)
    expect(rejection(state, "p1", undo)).toMatch(/undo/)
  })

  it("can be undone once another action has been taken", () => {
    let state = apply(board(), "p0", swapMorayDevon)
    state = apply(
      state,
      "p1",
      play(
        "Assemble-1",
        { _tag: "Assemble", Scots: "Warwick", Welsh: "Warwick", English: "Warwick" },
        {
          region: "Warwick",
          faction: "Scots"
        }
      )
    )
    const after = apply(state, "p2", undo)
    expect(after.regions.Moray.followers).toEqual(counts(1, 0, 0))
  })

  it("is still blocked after passes, which are not actions", () => {
    let state = apply(board(), "p0", swapMorayDevon)
    state = apply(state, "p1", pass)
    expect(rejection(state, "p2", undo)).toMatch(/undo/)
  })

  it("has no effect when the only swap would be an undo", () => {
    const tight = withRegion(board(), "Essex", counts(0, 0, 1))
    const state = apply(tight, "p0", swapMorayDevon)
    const after = apply(
      state,
      "p1",
      play("Manoeuvre", { _tag: "Manoeuvre", swap: null }, { region: "Moray", faction: "Welsh" })
    )
    expect(after.regions.Moray.followers).toEqual(counts(0, 0, 0))
  })

  it("must swap when a swap is possible", () => {
    expect(rejection(board(), "p0", play("Manoeuvre", { _tag: "Manoeuvre", swap: null }, null))).toMatch(
      /must make a swap/
    )
  })

  it("may swap two followers of the same faction", () => {
    const state = withRegion(board(), "Devon", counts(1, 0, 0))
    const after = apply(
      state,
      "p0",
      play(
        "Manoeuvre",
        {
          _tag: "Manoeuvre",
          swap: { a: { region: "Moray", faction: "Scots" }, b: { region: "Devon", faction: "Scots" } }
        },
        { region: "Essex", faction: "English" }
      )
    )
    expect(after.regions.Moray.followers).toEqual(counts(1, 0, 0))
  })
})

describe("Outmanoeuvre", () => {
  const board = () =>
    withRegion(
      withRegion(withRegion(blankBoard(3), "Moray", counts(1, 0, 0)), "Strathclyde", counts(0, 2, 1)),
      "Essex",
      counts(0, 0, 3)
    )

  const full = (factions: Array<"Scots" | "Welsh" | "English">) =>
    play(
      "Outmanoeuvre",
      {
        _tag: "Outmanoeuvre",
        swap: { single: { region: "Moray", faction: "Scots" }, group: { region: "Strathclyde", factions } }
      },
      { region: "Essex", faction: "English" }
    )

  it("swaps one follower for two in a bordering region", () => {
    const after = apply(board(), "p0", full(["Welsh", "English"]))
    expect(after.regions.Moray.followers).toEqual(counts(0, 1, 1))
    expect(after.regions.Strathclyde.followers).toEqual(counts(1, 1, 0))
  })

  it("must be one-for-two when that is possible", () => {
    expect(rejection(board(), "p0", full(["Welsh"]))).toMatch(/one-for-two/)
  })

  it("falls back to one-for-one", () => {
    const state = withRegion(board(), "Strathclyde", counts(0, 1, 0))
    const after = apply(state, "p0", full(["Welsh"]))
    expect(after.regions.Moray.followers).toEqual(counts(0, 1, 0))
    expect(after.regions.Strathclyde.followers).toEqual(counts(1, 0, 0))
  })

  it("only swaps between bordering regions", () => {
    const state = withRegion(withRegion(board(), "Strathclyde", counts(0, 0, 0)), "Devon", counts(0, 2, 0))
    expect(
      rejection(
        state,
        "p0",
        play(
          "Outmanoeuvre",
          {
            _tag: "Outmanoeuvre",
            swap: {
              single: { region: "Moray", faction: "Scots" },
              group: { region: "Devon", factions: ["Welsh", "Welsh"] }
            }
          },
          { region: "Essex", faction: "English" }
        )
      )
    ).toMatch(/one-for-two|not allowed/)
  })

  it("cannot be undone by the next player's Outmanoeuvre", () => {
    const state = apply(board(), "p0", full(["Welsh", "Welsh"]))
    const reverse = play(
      "Outmanoeuvre",
      {
        _tag: "Outmanoeuvre",
        swap: {
          single: { region: "Strathclyde", faction: "Scots" },
          group: { region: "Moray", factions: ["Welsh", "Welsh"] }
        }
      },
      { region: "Essex", faction: "English" }
    )
    expect(rejection(state, "p1", reverse)).toMatch(/undo/)
    const other = play(
      "Outmanoeuvre",
      {
        _tag: "Outmanoeuvre",
        swap: {
          single: { region: "Strathclyde", faction: "English" },
          group: { region: "Moray", factions: ["Welsh", "Welsh"] }
        }
      },
      { region: "Essex", faction: "English" }
    )
    expect(apply(state, "p1", other).regions.Moray.followers).toEqual(counts(0, 0, 1))
  })
})

describe("power struggles", () => {
  const ready = (followers: ReturnType<typeof counts>) =>
    withRegion(withRegion(inOrder(blankBoard()), "Moray", followers), "Essex", counts(0, 0, 2))

  it("happen when every player passes in a row, in the lowest-numbered region", () => {
    let state = ready(counts(3, 1, 0))
    state = apply(state, "p0", pass)
    expect(state.passes).toBe(1)
    const { state: after, events } = applied(state, "p1", pass)
    expect(after.regions.Moray.control).toEqual({ _tag: "Controlled", faction: "Scots" })
    expect(after.regions.Moray.followers).toEqual(counts(0, 0, 0))
    expect(after.supply).toEqual(counts(13, 11, 10))
    expect(after.track[0]!.resolved).toBe(true)
    expect(after.passes).toBe(0)
    expect(after.current).toBe(0)
    expect(events.map((event) => event._tag)).toEqual(["Passed", "Struggle"])
  })

  it("make a region unstable on a tie for the most followers", () => {
    let state = ready(counts(2, 2, 1))
    state = apply(apply(state, "p0", pass), "p1", pass)
    expect(state.regions.Moray.control).toEqual({ _tag: "Unstable" })
  })

  it("make an empty region unstable", () => {
    let state = ready(counts(0, 0, 0))
    state = apply(apply(state, "p0", pass), "p1", pass)
    expect(state.regions.Moray.control).toEqual({ _tag: "Unstable" })
  })

  it("restart the pass count after any action", () => {
    let state = ready(counts(1, 0, 0))
    state = apply(state, "p0", pass)
    state = apply(
      state,
      "p1",
      play("EnglishSupport", { _tag: "Support", region: "Warwick" }, { region: "Essex", faction: "English" })
    )
    state = apply(state, "p0", pass)
    expect(state.track[0]!.resolved).toBe(false)
    expect(state.passes).toBe(1)
  })

  it("end the game with a French invasion at three instability discs", () => {
    let state = withRegion(inOrder(blankBoard()), "Essex", counts(0, 0, 2))
    state = {
      ...state,
      players: state.players.map((player, i) => ({
        ...player,
        court: i === 0 ? counts(2, 2, 1) : counts(1, 1, 1),
        lastActionAt: i === 0 ? 5 : 3
      }))
    }
    for (let i = 0; i < 6; i++) state = apply(state, `p${i % 2}`, pass)
    expect(instabilityCount(state)).toBe(3)
    expect(state.result).toMatchObject({ ending: "Invasion", winners: ["p0"] })
    expect(rejection(state, "p0", pass)).toMatch(/over/)
  })
})

describe("players without cards", () => {
  it("pass automatically", () => {
    const base = withRegion(inOrder(blankBoard()), "Essex", counts(0, 0, 2))
    const state = { ...base, players: base.players.map((player, i) => (i === 1 ? { ...player, hand: [] } : player)) }
    const { state: after, events } = applied(
      state,
      "p0",
      play("EnglishSupport", { _tag: "Support", region: "Warwick" }, { region: "Essex", faction: "English" })
    )
    expect(events.map((event) => event._tag)).toEqual(["Played", "Passed"])
    expect(events[1]).toMatchObject({ automatic: true, player: "p1" })
    expect(after.current).toBe(0)
    expect(after.passes).toBe(1)
  })

  it("record when a player played their last card", () => {
    const base = blankBoard()
    const state = {
      ...base,
      actions: 9,
      players: base.players.map((player, i) =>
        i === 0 ? { ...player, hand: player.hand.filter((card) => card.kind === "Negotiate") } : player
      )
    }
    const after = apply(
      state,
      "p0",
      play("Negotiate", { _tag: "Negotiate", swap: { a: 0, b: 1, disc: state.track[0]!.region } }, null)
    )
    expect(after.players[0]!.emptiedHandAt).toBe(10)
  })
})

const finalBoard = (
  control: Partial<Record<(typeof REGIONS)[number], "Scots" | "Welsh" | "English" | "Unstable">>,
  winners: ReadonlyArray<"Scots" | "Welsh" | "English" | null>,
  playerCount = 2
): GameState => {
  const base = newGame(playerCount)
  return {
    ...base,
    regions: Object.fromEntries(
      REGIONS.map((region) => {
        const value = control[region]
        return [
          region,
          {
            followers: counts(0, 0, 0),
            control:
              value === undefined
                ? null
                : value === "Unstable"
                  ? { _tag: "Unstable" as const }
                  : { _tag: "Controlled" as const, faction: value }
          }
        ]
      })
    ) as GameState["regions"],
    struggles: winners.map((winner, i) => ({
      number: i + 1,
      slot: i,
      region: REGIONS[i]!,
      counts: counts(0, 0, 0),
      winner
    }))
  }
}

const withCourts = (
  state: GameState,
  courts: ReadonlyArray<ReturnType<typeof counts>>,
  emptied: ReadonlyArray<number | null> = []
): GameState => ({
  ...state,
  players: state.players.map((player, i) => ({ ...player, court: courts[i]!, emptiedHandAt: emptied[i] ?? null }))
})

describe("coronation", () => {
  // Scots and Welsh both control three; Welsh won most recently.
  const board = finalBoard(
    {
      Moray: "Scots",
      Strathclyde: "Scots",
      Lancaster: "Scots",
      Northumbria: "English",
      Gwynedd: "Welsh",
      Warwick: "Welsh",
      Devon: "English",
      Essex: "Welsh"
    },
    ["Scots", "Scots", "Scots", "English", "Welsh", "Welsh", "English", "Welsh"]
  )

  it("ranks factions by regions, breaking ties by the latest win", () => {
    expect(scoreCoronation(withCourts(board, [counts(0, 0, 0), counts(0, 0, 0)])).ranking).toEqual([
      "Welsh",
      "Scots",
      "English"
    ])
  })

  it("crowns the player with the most followers of the strongest faction", () => {
    const result = scoreCoronation(withCourts(board, [counts(5, 2, 0), counts(0, 3, 0)]))
    expect(result.winners).toEqual(["p1"])
  })

  it("breaks ties with the second faction, then with who emptied their hand first", () => {
    expect(scoreCoronation(withCourts(board, [counts(1, 3, 0), counts(2, 3, 0)])).winners).toEqual(["p1"])
    expect(scoreCoronation(withCourts(board, [counts(2, 3, 9), counts(2, 3, 0)], [12, 10])).winners).toEqual(["p1"])
    expect(scoreCoronation(withCourts(board, [counts(2, 3, 9), counts(2, 3, 0)], [12, null])).winners).toEqual(["p0"])
    const shared = scoreCoronation(withCourts(board, [counts(2, 3, 9), counts(2, 3, 0)]))
    expect(shared.winners).toEqual(["p0", "p1"])
  })

  it("skips the second-faction tiebreak when second place is itself undecided", () => {
    const lopsided = finalBoard(
      {
        Moray: "Scots",
        Strathclyde: "Scots",
        Lancaster: "Scots",
        Northumbria: "Scots",
        Gwynedd: "Scots",
        Warwick: "Scots",
        Devon: "Unstable",
        Essex: "Unstable"
      },
      ["Scots", "Scots", "Scots", "Scots", "Scots", "Scots", null, null]
    )
    const result = scoreCoronation(withCourts(lopsided, [counts(3, 5, 0), counts(3, 0, 0)], [20, 18]))
    expect(result.winners).toEqual(["p1"])
  })

  it("crowns the winner's teammate too in a four-player game", () => {
    const four = finalBoard({ Moray: "Scots", Strathclyde: "Scots" }, ["Scots", "Scots"], 4)
    const result = scoreCoronation(
      withCourts(four, [counts(1, 0, 0), counts(2, 0, 0), counts(4, 0, 0), counts(3, 0, 0)])
    )
    expect(result.winners).toEqual(["p0", "p2"])
  })

  it("lets a tie between teammates stand without a tiebreaker", () => {
    const four = finalBoard({ Moray: "Scots" }, ["Scots"], 4)
    const result = scoreCoronation(
      withCourts(four, [counts(4, 0, 0), counts(2, 9, 0), counts(4, 0, 0), counts(3, 0, 0)])
    )
    expect(result.winners).toEqual(["p0", "p2"])
  })
})

describe("invasion", () => {
  it("rewards complete sets and then the most recent action", () => {
    const base = newGame(3)
    const state = {
      ...base,
      players: base.players.map((player, i) => ({
        ...player,
        court: [counts(2, 2, 2), counts(3, 2, 2), counts(5, 5, 1)][i]!,
        lastActionAt: [4, 7, 9][i]!
      }))
    }
    const result = scoreInvasion(state)
    expect(result.winners).toEqual(["p1"])
    expect(result.decidedBy).toMatch(/most recent/)
  })

  it("combines teammates' courts in a four-player game", () => {
    const base = newGame(4)
    const state = {
      ...base,
      players: base.players.map((player, i) => ({
        ...player,
        court: [counts(2, 0, 1), counts(1, 1, 1), counts(0, 2, 1), counts(1, 1, 0)][i]!,
        lastActionAt: i
      }))
    }
    expect(scoreInvasion(state).winners).toEqual(["p0", "p2"])
  })
})

describe("player views", () => {
  it("hide other hands and all but the top discard until the game ends", () => {
    let state = blankBoard()
    state = apply(
      state,
      "p0",
      play("WelshSupport", { _tag: "Support", region: "Devon" }, { region: "Devon", faction: "Welsh" })
    )
    const view = viewFor(state, "p1")
    expect(view.players[0]!.hand).toBeNull()
    expect(view.players[0]!.discard).toBeNull()
    expect(view.players[0]!.discardTop).toBe("WelshSupport")
    expect(view.players[0]!.handCount).toBe(7)
    expect(view.players[1]!.hand).toHaveLength(8)
  })
})

describe("random games", () => {
  it("always keep every follower, keep resolved regions empty and finish", () => {
    let finished = 0
    for (const playerCount of [2, 3, 4]) {
      for (let seed = 1; seed <= 250; seed++) {
        const random = seededRandom(seed * 7919 + playerCount)
        let state = newGame(playerCount, seed, seed % playerCount)
        const expected = followerTotal(state)
        for (let step = 0; state.result === null; step++) {
          expect(step).toBeLessThan(500)
          state = apply(state, state.players[state.current]!.id, randomIntent(state, random, 0.25))
          expect(followerTotal(state)).toBe(expected)
          for (const region of REGIONS) {
            if (state.regions[region].control !== null) expect(total(state.regions[region].followers)).toBe(0)
            for (const faction of FACTIONS) expect(state.regions[region].followers[faction]).toBeGreaterThanOrEqual(0)
          }
          for (const faction of FACTIONS) expect(state.supply[faction]).toBeGreaterThanOrEqual(0)
          expect(state.track.filter((slot) => slot.resolved)).toHaveLength(state.struggles.length)
          if (state.result === null) {
            expect(state.players[state.current]!.hand.length).toBeGreaterThan(0)
            expect(state.passes).toBeLessThan(playerCount)
          }
        }
        const result = state.result!
        expect(result.ending === "Invasion").toBe(instabilityCount(state) >= 3)
        if (result.ending === "Coronation") expect(state.track.every((slot) => slot.resolved)).toBe(true)
        expect(result.winners.length).toBeGreaterThan(0)
        finished += 1
      }
    }
    expect(finished).toBe(750)
  })
})
