import { Result } from "effect"
import {
  adjust,
  borders,
  emptyCounts,
  FACTION_ADJECTIVE,
  FACTIONS,
  HOME,
  NEIGHBOURS,
  REGIONS,
  total,
  type Faction,
  type FactionCounts,
  type RegionId
} from "./Board.ts"
import type {
  Card,
  CardKind,
  Choice,
  CardEffect,
  GameEvent,
  GameResult,
  GameState,
  Intent,
  Pick,
  SwapRecord
} from "./State.ts"

type Mutable<T> = { -readonly [K in keyof T]: Mutable<T[K]> }
type Draft = Mutable<GameState>

const LOG_LIMIT = 120

/** Game states are plain JSON, so a JSON round trip is a deep copy. */
const clone = <A>(value: A): A => JSON.parse(JSON.stringify(value)) as A

// ---------------------------------------------------------------------------
// Setup

/** A small seeded generator, so a game's setup can be replayed in tests. */
export const seededRandom = (seed: number): (() => number) => {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const shuffle = <A>(items: Array<A>, random: () => number): Array<A> => {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const swap = items[i]!
    items[i] = items[j]!
    items[j] = swap
  }
  return items
}

const STARTING_HAND: ReadonlyArray<Card> = [
  { id: "ScottishSupport", kind: "ScottishSupport" },
  { id: "WelshSupport", kind: "WelshSupport" },
  { id: "EnglishSupport", kind: "EnglishSupport" },
  { id: "Negotiate", kind: "Negotiate" },
  { id: "Manoeuvre", kind: "Manoeuvre" },
  { id: "Outmanoeuvre", kind: "Outmanoeuvre" },
  { id: "Assemble-1", kind: "Assemble" },
  { id: "Assemble-2", kind: "Assemble" }
]

export interface SetupOptions {
  readonly players: ReadonlyArray<{ readonly id: string; readonly name: string }>
  readonly seed: number
  /** Index into `players` of the start player. */
  readonly startPlayer: number
}

export const setupGame = (options: SetupOptions): GameState => {
  const count = options.players.length
  if (count < 2 || count > 4) throw new Error("The King is Dead needs 2 to 4 players.")
  const random = seededRandom(options.seed)
  // A two-player game returns two followers of each faction to the box.
  const perFaction = count === 2 ? 16 : 18

  const regions = Object.fromEntries(
    REGIONS.map((region) => [region, { followers: emptyCounts(), control: null }])
  ) as Draft["regions"]
  for (const faction of FACTIONS) regions[HOME[faction]].followers[faction] = 2

  const bag = shuffle(
    FACTIONS.flatMap((faction) => Array.from({ length: perFaction - 2 }, () => faction)),
    random
  )
  const draw = (): Faction => {
    const faction = bag.pop()
    if (faction === undefined) throw new Error("The bag ran out during setup.")
    return faction
  }

  const players = options.players.map((player) => {
    const court = emptyCounts() as Mutable<FactionCounts>
    for (let i = 0; i < 2; i++) court[draw()] += 1
    return {
      id: player.id,
      name: player.name,
      hand: STARTING_HAND.map((card) => ({ ...card })),
      discard: [],
      court,
      emptiedHandAt: null,
      lastActionAt: null
    }
  })

  for (const region of REGIONS) {
    const followers = regions[region].followers
    while (total(followers) < 4) followers[draw()] += 1
  }

  const supply = emptyCounts() as Mutable<FactionCounts>
  for (const faction of bag) supply[faction] += 1

  return {
    teams: count === 4,
    players,
    regions,
    supply,
    track: shuffle([...REGIONS], random).map((region) => ({
      region,
      resolved: false,
      negotiatedBy: null
    })),
    current: ((options.startPlayer % count) + count) % count,
    passes: 0,
    actions: 0,
    lastAction: null,
    struggles: [],
    result: null,
    seq: 0,
    log: []
  }
}

// ---------------------------------------------------------------------------
// Queries over a state

export const isOpen = (state: GameState, region: RegionId): boolean => state.regions[region].control === null

const controlledBy = (state: GameState, region: RegionId, faction: Faction): boolean => {
  const control = state.regions[region].control
  return control?._tag === "Controlled" && control.faction === faction
}

export const openRegions = (state: GameState): ReadonlyArray<RegionId> =>
  REGIONS.filter((region) => isOpen(state, region))

export const instabilityCount = (state: GameState): number =>
  REGIONS.filter((region) => state.regions[region].control?._tag === "Unstable").length

export const contestedSlot = (state: GameState): number => state.track.findIndex((slot) => !slot.resolved)

export const SUPPORT_FACTION: Readonly<Partial<Record<CardKind, Faction>>> = {
  ScottishSupport: "Scots",
  WelshSupport: "Welsh",
  EnglishSupport: "English"
}

/**
 * Regions a Support card of `faction` may place into: open regions bordering a
 * region that faction controls, or bordering its home while home is unresolved.
 */
export const supportRegions = (state: GameState, faction: Faction): ReadonlyArray<RegionId> => {
  const home = HOME[faction]
  const homeOpen = isOpen(state, home)
  return REGIONS.filter(
    (region) =>
      isOpen(state, region) &&
      (NEIGHBOURS[region].some((neighbour) => controlledBy(state, neighbour, faction)) ||
        (homeOpen && borders(region, home)))
  )
}

/** Track positions whose region card may still be swapped by Negotiate. */
export const negotiableSlots = (state: GameState): ReadonlyArray<number> =>
  state.track.flatMap((slot, index) => (!slot.resolved && slot.negotiatedBy === null ? [index] : []))

const pickKey = (pick: Pick): string => `${pick.region}:${pick.faction}`

const pairKey = (a: Pick, b: Pick): string => {
  const [x, y] = [pickKey(a), pickKey(b)].toSorted()
  return `pair|${x}|${y}`
}

const groupKey = (single: Pick, region: RegionId, factions: ReadonlyArray<Faction>): string =>
  factions.length === 1
    ? pairKey(single, { region, faction: factions[0]! })
    : `group|${pickKey(single)}|${region}:${factions.toSorted().join("+")}`

const presentFactions = (state: GameState, region: RegionId): ReadonlyArray<Faction> =>
  FACTIONS.filter((faction) => state.regions[region].followers[faction] > 0)

/**
 * The swap that would reverse the previous action, if that action was `kind`
 * played by another player. "You cannot use a Manoeuvre to undo a Manoeuvre
 * taken by another player, unless at least one other action has been taken since."
 */
const forbiddenUndo = (state: GameState, kind: CardKind, player: string): string | null => {
  const last = state.lastAction
  if (last === null || last.kind !== kind || last.by === player || last.swap === null) return null
  const { a, b, fromA, fromB } = last.swap
  // `fromA` now sits in `b` and `fromB` now sits in `a`; moving them back is the undo.
  if (fromA.length === 1 && fromB.length === 1) {
    return pairKey({ region: a, faction: fromB[0]! }, { region: b, faction: fromA[0]! })
  }
  if (fromA.length === 1 && fromB.length === 2) {
    return groupKey({ region: b, faction: fromA[0]! }, a, fromB)
  }
  return null
}

export interface ManoeuvreOption {
  readonly a: Pick
  readonly b: Pick
}

/** Every legal Manoeuvre swap for `player`, one entry per unordered pair. */
export const manoeuvreOptions = (state: GameState, player: string): ReadonlyArray<ManoeuvreOption> => {
  const forbidden = forbiddenUndo(state, "Manoeuvre", player)
  const options: Array<ManoeuvreOption> = []
  REGIONS.forEach((regionA, i) => {
    if (!isOpen(state, regionA)) return
    for (const regionB of REGIONS.slice(i + 1)) {
      if (!isOpen(state, regionB)) continue
      for (const factionA of presentFactions(state, regionA)) {
        for (const factionB of presentFactions(state, regionB)) {
          const a = { region: regionA, faction: factionA }
          const b = { region: regionB, faction: factionB }
          if (pairKey(a, b) !== forbidden) options.push({ a, b })
        }
      }
    }
  })
  return options
}

export interface OutmanoeuvreOption {
  readonly single: Pick
  readonly group: { readonly region: RegionId; readonly factions: ReadonlyArray<Faction> }
}

/**
 * Legal Outmanoeuvre swaps for `player`. `full` swaps one follower for two in a
 * bordering region; when none exists the player must make a one-for-one swap
 * from `partial` instead.
 */
export const outmanoeuvreOptions = (
  state: GameState,
  player: string
): { readonly full: ReadonlyArray<OutmanoeuvreOption>; readonly partial: ReadonlyArray<OutmanoeuvreOption> } => {
  const forbidden = forbiddenUndo(state, "Outmanoeuvre", player)
  const full: Array<OutmanoeuvreOption> = []
  const partial: Array<OutmanoeuvreOption> = []
  const seenPartial = new Set<string>()
  for (const regionA of REGIONS) {
    if (!isOpen(state, regionA)) continue
    for (const regionB of NEIGHBOURS[regionA]) {
      if (!isOpen(state, regionB)) continue
      const inB = state.regions[regionB].followers
      for (const x of presentFactions(state, regionA)) {
        const single = { region: regionA, faction: x }
        FACTIONS.forEach((y1, i) => {
          for (const y2 of FACTIONS.slice(i)) {
            const enough = y1 === y2 ? inB[y1] >= 2 : inB[y1] >= 1 && inB[y2] >= 1
            if (!enough) continue
            const factions = [y1, y2]
            if (groupKey(single, regionB, factions) !== forbidden) {
              full.push({ single, group: { region: regionB, factions } })
            }
          }
        })
        for (const y of presentFactions(state, regionB)) {
          const key = groupKey(single, regionB, [y])
          if (key === forbidden || seenPartial.has(key)) continue
          seenPartial.add(key)
          partial.push({ single, group: { region: regionB, factions: [y] } })
        }
      }
    }
  }
  return { full, partial }
}

/** Followers a player may summon to court: any follower in any region. */
export const summonOptions = (state: GameState): ReadonlyArray<Pick> =>
  REGIONS.flatMap((region) => presentFactions(state, region).map((faction) => ({ region, faction })))

// ---------------------------------------------------------------------------
// Resolving a card's effect

class RuleError {
  readonly message: string
  constructor(message: string) {
    this.message = message
  }
}

const fail = (message: string): never => {
  throw new RuleError(message)
}

const place = (draft: Draft, region: RegionId, faction: Faction, count: number): CardEffect => {
  draft.supply[faction] -= count
  draft.regions[region].followers[faction] += count
  return { _tag: "Placed", region, faction, count }
}

const moveBetween = (
  draft: Draft,
  a: RegionId,
  b: RegionId,
  fromA: ReadonlyArray<Faction>,
  fromB: ReadonlyArray<Faction>
): SwapRecord => {
  for (const faction of fromA) {
    if (draft.regions[a].followers[faction] <= 0) fail(`There is no ${faction} follower in ${a} to move.`)
    draft.regions[a].followers[faction] -= 1
  }
  for (const faction of fromB) {
    if (draft.regions[b].followers[faction] <= 0) fail(`There is no ${faction} follower in ${b} to move.`)
    draft.regions[b].followers[faction] -= 1
  }
  for (const faction of fromA) draft.regions[b].followers[faction] += 1
  for (const faction of fromB) draft.regions[a].followers[faction] += 1
  return { a, b, fromA: [...fromA], fromB: [...fromB] }
}

interface Resolution {
  readonly effects: ReadonlyArray<CardEffect>
  readonly swap: SwapRecord | null
}

const noEffect: Resolution = { effects: [{ _tag: "NoEffect" }], swap: null }

const resolveCard = (draft: Draft, player: string, kind: CardKind, choice: Choice): Resolution => {
  const supported = SUPPORT_FACTION[kind]
  if (supported !== undefined) {
    if (choice._tag !== "Support") return fail("That choice does not match the card.")
    const count = Math.min(2, draft.supply[supported])
    const eligible = supportRegions(draft, supported)
    if (count === 0 || eligible.length === 0) {
      if (choice.region !== null) fail("This card has no effect right now.")
      return noEffect
    }
    if (choice.region === null) return fail("Choose a region for the followers.")
    if (!eligible.includes(choice.region)) fail(`${choice.region} is not a legal region for this card.`)
    return { effects: [place(draft, choice.region, supported, count)], swap: null }
  }

  switch (kind) {
    case "Assemble": {
      if (choice._tag !== "Assemble") return fail("That choice does not match the card.")
      const open = openRegions(draft)
      const effects: Array<CardEffect> = []
      for (const faction of FACTIONS) {
        const target = choice[faction]
        if (draft.supply[faction] === 0 || open.length === 0) {
          if (target !== null) fail(`There are no ${faction} followers in the supply.`)
          continue
        }
        if (target === null) fail(`Choose a region for the ${faction} follower.`)
        else if (!open.includes(target)) fail(`${target} is already resolved.`)
        else effects.push(place(draft, target, faction, 1))
      }
      return effects.length === 0 ? noEffect : { effects, swap: null }
    }
    case "Negotiate": {
      if (choice._tag !== "Negotiate") return fail("That choice does not match the card.")
      const eligible = negotiableSlots(draft)
      if (eligible.length < 2) {
        if (choice.swap !== null) fail("Fewer than two region cards can be swapped.")
        return noEffect
      }
      const swap = choice.swap
      if (swap === null) return fail("Choose two region cards to swap.")
      if (swap.a === swap.b || !eligible.includes(swap.a) || !eligible.includes(swap.b)) {
        fail("Choose two different face-up region cards without a negotiation disc.")
      }
      const slotA = draft.track[swap.a]!
      const slotB = draft.track[swap.b]!
      if (swap.disc !== slotA.region && swap.disc !== slotB.region) {
        fail("The negotiation disc goes on one of the swapped cards.")
      }
      const regionA = slotA.region
      slotA.region = slotB.region
      slotB.region = regionA
      const discSlot = slotA.region === swap.disc ? slotA : slotB
      discSlot.negotiatedBy = player
      return { effects: [{ _tag: "Negotiated", a: swap.a, b: swap.b, disc: swap.disc }], swap: null }
    }
    case "Manoeuvre": {
      if (choice._tag !== "Manoeuvre") return fail("That choice does not match the card.")
      const options = manoeuvreOptions(draft, player)
      if (options.length === 0) {
        if (choice.swap !== null) fail("No Manoeuvre swap is possible.")
        return noEffect
      }
      const swap = choice.swap
      if (swap === null) return fail("You must make a swap if one is possible.")
      const key = pairKey(swap.a, swap.b)
      if (!options.some((option) => pairKey(option.a, option.b) === key)) {
        fail(
          swap.a.region === swap.b.region
            ? "Swap followers between two different regions."
            : "That swap is not allowed. It may undo the last Manoeuvre."
        )
      }
      const record = moveBetween(draft, swap.a.region, swap.b.region, [swap.a.faction], [swap.b.faction])
      return { effects: [{ _tag: "Swapped", swap: record }], swap: record }
    }
    case "Outmanoeuvre": {
      if (choice._tag !== "Outmanoeuvre") return fail("That choice does not match the card.")
      const { full, partial } = outmanoeuvreOptions(draft, player)
      const required = full.length > 0 ? full : partial
      if (required.length === 0) {
        if (choice.swap !== null) fail("No Outmanoeuvre swap is possible.")
        return noEffect
      }
      const swap = choice.swap
      if (swap === null) return fail("You must make a swap if one is possible.")
      const key = groupKey(swap.single, swap.group.region, swap.group.factions)
      const keys = required.map((option) => groupKey(option.single, option.group.region, option.group.factions))
      if (!keys.includes(key)) {
        fail(
          full.length > 0 && swap.group.factions.length !== 2
            ? "A one-for-two swap is possible, so you must make one."
            : "That swap is not allowed. Check the regions border, or it may undo the last Outmanoeuvre."
        )
      }
      const record = moveBetween(
        draft,
        swap.single.region,
        swap.group.region,
        [swap.single.faction],
        swap.group.factions
      )
      return { effects: [{ _tag: "Swapped", swap: record }], swap: record }
    }
  }
  return fail("Unknown card.")
}

// ---------------------------------------------------------------------------
// Turn flow

const emit = (draft: Draft, events: Array<GameEvent>, event: GameEvent): void => {
  events.push(event)
  draft.log.push(event as Mutable<GameEvent>)
  if (draft.log.length > LOG_LIMIT) draft.log.splice(0, draft.log.length - LOG_LIMIT)
}

const nextSeq = (draft: Draft): number => {
  draft.seq += 1
  return draft.seq
}

const resolveStruggle = (draft: Draft, events: Array<GameEvent>): void => {
  const slot = contestedSlot(draft)
  if (slot < 0) return
  const trackSlot = draft.track[slot]!
  const region = draft.regions[trackSlot.region]
  const counts = { ...region.followers }
  const most = Math.max(...FACTIONS.map((faction) => counts[faction]))
  const leaders = FACTIONS.filter((faction) => counts[faction] === most)
  const winner = most > 0 && leaders.length === 1 ? leaders[0]! : null

  region.control = winner === null ? { _tag: "Unstable" } : { _tag: "Controlled", faction: winner }
  for (const faction of FACTIONS) {
    draft.supply[faction] += counts[faction]
    region.followers[faction] = 0
  }
  trackSlot.resolved = true
  const record = { number: draft.struggles.length + 1, slot, region: trackSlot.region, counts, winner }
  draft.struggles.push(record)
  emit(draft, events, { _tag: "Struggle", seq: nextSeq(draft), record })

  if (instabilityCount(draft) >= 3) finish(draft, events, scoreInvasion(draft))
  else if (draft.track.every((space) => space.resolved)) finish(draft, events, scoreCoronation(draft))
}

const finish = (draft: Draft, events: Array<GameEvent>, result: GameResult): void => {
  draft.result = result as Mutable<GameResult>
  emit(draft, events, { _tag: "Ended", seq: nextSeq(draft), result })
}

const advance = (draft: Draft): void => {
  draft.current = (draft.current + 1) % draft.players.length
}

const pass = (draft: Draft, events: Array<GameEvent>, automatic: boolean): void => {
  const player = draft.players[draft.current]!
  draft.passes += 1
  emit(draft, events, { _tag: "Passed", seq: nextSeq(draft), player: player.id, automatic })
  if (draft.passes >= draft.players.length) {
    draft.passes = 0
    resolveStruggle(draft, events)
  }
  if (draft.result === null) advance(draft)
}

/** A player with no cards left can only pass, so the game passes for them. */
const passForEmptyHands = (draft: Draft, events: Array<GameEvent>): void => {
  while (draft.result === null && draft.players[draft.current]!.hand.length === 0) {
    pass(draft, events, true)
  }
}

export interface Applied {
  readonly state: GameState
  readonly events: ReadonlyArray<GameEvent>
}

const play = (draft: Draft, events: Array<GameEvent>, intent: Extract<Intent, { _tag: "Play" }>): void => {
  const player = draft.players[draft.current]!
  const cardIndex = player.hand.findIndex((card) => card.id === intent.card)
  if (cardIndex < 0) fail("That card is not in your hand.")
  const card = player.hand[cardIndex]!

  const resolution = resolveCard(draft, player.id, card.kind, intent.choice)

  // Immediately after taking an action, summon a follower from any region.
  const summonable = summonOptions(draft)
  const summon = intent.summon
  if (summonable.length === 0) {
    if (summon !== null) fail("There are no followers left on the board to summon.")
  } else if (summon === null) {
    fail("Choose a follower to summon to your court.")
  } else {
    if (draft.regions[summon.region].followers[summon.faction] <= 0) {
      fail(`There is no ${summon.faction} follower in ${summon.region}.`)
    }
    draft.regions[summon.region].followers[summon.faction] -= 1
    player.court[summon.faction] += 1
  }

  player.hand.splice(cardIndex, 1)
  player.discard.push(card)
  draft.actions += 1
  player.lastActionAt = draft.actions
  if (player.hand.length === 0 && player.emptiedHandAt === null) player.emptiedHandAt = draft.actions
  draft.lastAction = { by: player.id, kind: card.kind, swap: resolution.swap as Mutable<SwapRecord> | null }
  draft.passes = 0

  emit(draft, events, {
    _tag: "Played",
    seq: nextSeq(draft),
    player: player.id,
    card: card.kind,
    effects: resolution.effects,
    summoned: summon
  })
  advance(draft)
}

/** Applies a player's intent, or explains why the rules don't allow it. */
export const applyIntent = (state: GameState, playerId: string, intent: Intent): Result.Result<Applied, string> => {
  if (state.result !== null) return Result.fail("The game is over.")
  const index = state.players.findIndex((player) => player.id === playerId)
  if (index < 0) return Result.fail("You are not playing in this game.")
  if (index !== state.current) return Result.fail("It is not your turn.")

  const draft = clone(state) as Draft
  const events: Array<GameEvent> = []
  try {
    if (intent._tag === "Pass") pass(draft, events, false)
    else play(draft, events, intent)
    passForEmptyHands(draft, events)
  } catch (error) {
    if (error instanceof RuleError) return Result.fail(error.message)
    throw error
  }
  return Result.succeed({ state: draft, events })
}

/**
 * The board after a card's effect but before the summon, so a client can
 * offer the followers left to summon.
 */
export const previewCard = (
  state: GameState,
  playerId: string,
  cardId: string,
  choice: Choice
): Result.Result<GameState, string> => {
  const player = state.players.find((candidate) => candidate.id === playerId)
  const card = player?.hand.find((candidate) => candidate.id === cardId)
  if (player === undefined || card === undefined) return Result.fail("That card is not in your hand.")
  const draft = clone(state) as Draft
  try {
    resolveCard(draft, player.id, card.kind, choice)
  } catch (error) {
    if (error instanceof RuleError) return Result.fail(error.message)
    throw error
  }
  return Result.succeed(draft)
}

// ---------------------------------------------------------------------------
// Scoring

export const teamOf = (state: GameState, index: number): number | null => (state.teams ? index % 2 : null)

export const regionsControlled = (state: GameState): FactionCounts =>
  REGIONS.reduce((counts, region) => {
    const control = state.regions[region].control
    return control?._tag === "Controlled" ? adjust(counts, control.faction, 1) : counts
  }, emptyCounts())

export const completeSets = (court: FactionCounts): number => Math.min(court.Scots, court.Welsh, court.English)

const lastWin = (state: GameState, faction: Faction): number =>
  Math.max(0, ...state.struggles.filter((record) => record.winner === faction).map((record) => record.number))

/** Factions from most to least powerful, as placed on the Coronation card. */
export const factionRanking = (state: GameState): ReadonlyArray<Faction> => {
  const controlled = regionsControlled(state)
  return FACTIONS.toSorted((x, y) => controlled[y] - controlled[x] || lastWin(state, y) - lastWin(state, x))
}

const standings = (state: GameState) =>
  state.players.map((player) => ({
    player: player.id,
    court: player.court,
    sets: completeSets(player.court)
  }))

const keepBest = <A>(items: ReadonlyArray<A>, score: (item: A) => number): ReadonlyArray<A> => {
  const best = Math.max(...items.map(score))
  return items.filter((item) => score(item) === best)
}

const withTeammates = (state: GameState, indices: ReadonlyArray<number>): ReadonlyArray<string> => {
  const winners = new Set<number>(indices)
  if (state.teams) for (const index of indices) winners.add((index + 2) % state.players.length)
  return [...winners].toSorted((a, b) => a - b).map((index) => state.players[index]!.id)
}

const oneSide = (state: GameState, indices: ReadonlyArray<number>): boolean =>
  indices.length === 1 || (state.teams && new Set(indices.map((index) => index % 2)).size === 1)

export const scoreCoronation = (state: GameState): GameResult => {
  const ranking = factionRanking(state)
  const controlled = regionsControlled(state)
  const [first, second, third] = ranking as [Faction, Faction, Faction]
  const court = (index: number) => state.players[index]!.court

  let candidates: ReadonlyArray<number> = keepBest(
    state.players.map((_, index) => index),
    (index) => court(index)[first]
  )
  let decidedBy = `Most ${FACTION_ADJECTIVE[first]} followers in court`

  // The second faction only breaks ties when its rank is settled.
  const secondSettled = controlled[second] !== controlled[third] || lastWin(state, second) !== lastWin(state, third)
  if (!oneSide(state, candidates) && secondSettled) {
    candidates = keepBest(candidates, (index) => court(index)[second])
    decidedBy = `Tied on ${FACTION_ADJECTIVE[first]} followers; most ${FACTION_ADJECTIVE[second]} followers broke the tie`
  }

  if (!oneSide(state, candidates)) {
    const finishedAt = (index: number): number | null => {
      if (!state.teams) return state.players[index]!.emptiedHandAt
      const mine = state.players[index]!.emptiedHandAt
      const mate = state.players[(index + 2) % state.players.length]!.emptiedHandAt
      return mine === null || mate === null ? null : Math.max(mine, mate)
    }
    const finished = candidates.filter((index) => finishedAt(index) !== null)
    if (finished.length > 0) {
      candidates = keepBest(finished, (index) => -finishedAt(index)!)
      decidedBy = state.teams
        ? "Still tied; their team played all its cards first"
        : "Still tied; they played all their cards first"
    } else {
      decidedBy = "Still tied after every tiebreaker, so the crown is shared"
    }
  }

  return {
    ending: "Coronation",
    ranking,
    regionsControlled: controlled,
    winners: withTeammates(state, candidates),
    decidedBy,
    standings: standings(state)
  }
}

export const scoreInvasion = (state: GameState): GameResult => {
  const indices = state.players.map((_, index) => index)
  const sideCourt = (index: number): FactionCounts => {
    const own = state.players[index]!.court
    if (!state.teams) return own
    const mate = state.players[(index + 2) % state.players.length]!.court
    return { Scots: own.Scots + mate.Scots, Welsh: own.Welsh + mate.Welsh, English: own.English + mate.English }
  }
  const lastActed = (index: number): number | null => {
    const own = state.players[index]!.lastActionAt
    if (!state.teams) return own
    const mate = state.players[(index + 2) % state.players.length]!.lastActionAt
    return own === null ? mate : mate === null ? own : Math.max(own, mate)
  }

  let candidates = keepBest(indices, (index) => completeSets(sideCourt(index)))
  const sets = completeSets(sideCourt(candidates[0]!))
  let decidedBy = `Most complete sets of followers (${sets})`
  if (!oneSide(state, candidates)) {
    const acted = candidates.filter((index) => lastActed(index) !== null)
    if (acted.length > 0) {
      candidates = keepBest(acted, (index) => lastActed(index)!)
      decidedBy = state.teams
        ? `Tied on ${sets} sets; their team played the most recent action card`
        : `Tied on ${sets} sets; they played the most recent action card`
    } else {
      decidedBy = "Still tied after every tiebreaker, so victory is shared"
    }
  }

  return {
    ending: "Invasion",
    ranking: [],
    regionsControlled: regionsControlled(state),
    winners: withTeammates(state, candidates),
    decidedBy,
    standings: standings(state)
  }
}
