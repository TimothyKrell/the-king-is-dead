import type { CardKind, Faction, GameEvent, GameView, Pick, RegionId } from "@kid/game"
import type { SpriteName } from "./Sprites.ts"

export type Color = "blue" | "red" | "yellow" | "purple" | "black"

export const FACTION_COLOR: Readonly<Record<Faction, Color>> = {
  Scots: "blue",
  Welsh: "red",
  English: "yellow"
}

export const FACTION_NAME: Readonly<
  Record<Faction, { readonly one: string; readonly many: string; readonly adjective: string }>
> = {
  Scots: { one: "Scot", many: "Scots", adjective: "Scottish" },
  Welsh: { one: "Welsh follower", many: "Welsh", adjective: "Welsh" },
  English: { one: "English follower", many: "English", adjective: "English" }
}

/** "a Scottish follower", "an English follower". */
export const aFollower = (faction: Faction): string =>
  `${faction === "English" ? "an" : "a"} ${FACTION_NAME[faction].adjective} follower`

export const followers = (faction: Faction, count: number): string =>
  faction === "Scots"
    ? `${count} ${count === 1 ? "Scot" : "Scots"}`
    : `${count} ${FACTION_NAME[faction].adjective} ${count === 1 ? "follower" : "followers"}`

export const warrior = (faction: Faction, pose: "idle" | "run" | "attack" | "guard" = "idle"): SpriteName =>
  `units/warrior-${pose}-${FACTION_COLOR[faction]}`

export interface CardInfo {
  readonly name: string
  readonly short: string
  readonly rules: ReadonlyArray<string>
  readonly art: SpriteName
  readonly color: Color
}

const support = (faction: Faction, home: RegionId): CardInfo => ({
  name: `${FACTION_NAME[faction].adjective} Support`,
  short: `+2 ${FACTION_NAME[faction].many} next to ${FACTION_NAME[faction].many} land`,
  rules: [
    `Place two ${FACTION_NAME[faction].adjective} followers from the supply into one region that borders a region the ${FACTION_NAME[faction].many} control.`,
    `While ${home} is unresolved, you may instead place them into a region bordering ${home}.`,
    "If the supply has fewer than two, place as many as you can."
  ],
  art: warrior(faction),
  color: FACTION_COLOR[faction]
})

export const CARD_INFO: Readonly<Record<CardKind, CardInfo>> = {
  ScottishSupport: support("Scots", "Moray"),
  WelshSupport: support("Welsh", "Gwynedd"),
  EnglishSupport: support("English", "Essex"),
  Assemble: {
    name: "Assemble",
    short: "+1 of each faction anywhere",
    rules: [
      "Place a Scottish, a Welsh and an English follower from the supply into any regions, together or apart.",
      "Skip a faction that has no followers left in the supply."
    ],
    art: "units/pawn-idle-purple",
    color: "purple"
  },
  Negotiate: {
    name: "Negotiate",
    short: "Swap the order of two struggles",
    rules: [
      "Swap the positions of any two face-up region cards, changing the order of power struggles.",
      "Put your negotiation disc on one of them. A card with a disc, or a resolved card, can't be swapped."
    ],
    art: "units/monk-idle-purple",
    color: "purple"
  },
  Manoeuvre: {
    name: "Manoeuvre",
    short: "Swap followers between any two regions",
    rules: [
      "Swap a follower in any region with a follower in any other region.",
      "You must swap if you can. You can't directly undo another player's Manoeuvre."
    ],
    art: "units/archer-idle-purple",
    color: "purple"
  },
  Outmanoeuvre: {
    name: "Outmanoeuvre",
    short: "Swap one follower for two next door",
    rules: [
      "Swap a follower in any region with two followers in a bordering region.",
      "If no one-for-two swap exists, swap one for one with a bordering region. You can't directly undo another player's Outmanoeuvre."
    ],
    art: "units/lancer-idle-purple",
    color: "purple"
  }
}

export const describePick = (pick: Pick): string => `${FACTION_NAME[pick.faction].adjective} in ${pick.region}`

const nameOf = (game: GameView, id: string): string =>
  game.players.find((player) => player.id === id)?.name ?? "Someone"

/** One line for the chronicle. */
export const describeEvent = (game: GameView, event: GameEvent): string => {
  switch (event._tag) {
    case "Played": {
      const who = nameOf(game, event.player)
      const card = CARD_INFO[event.card].name
      const effects = event.effects
        .map((effect) => {
          switch (effect._tag) {
            case "Placed":
              return `placed ${followers(effect.faction, effect.count)} in ${effect.region}`
            case "Swapped": {
              const { a, b, fromA, fromB } = effect.swap
              const list = (factions: ReadonlyArray<Faction>) =>
                factions.map((faction) => FACTION_NAME[faction].adjective).join(" + ")
              return `swapped ${list(fromA)} in ${a} for ${list(fromB)} in ${b}`
            }
            case "Negotiated":
              return `swapped struggles ${effect.a + 1} and ${effect.b + 1} and sealed ${effect.disc}`
            case "NoEffect":
              return "had no effect"
          }
        })
        .join(", ")
      const summon =
        event.summoned === null
          ? ""
          : `, then summoned ${aFollower(event.summoned.faction)} from ${event.summoned.region}`
      return `${who} played ${card}: ${effects}${summon}.`
    }
    case "Passed":
      return event.automatic
        ? `${nameOf(game, event.player)} has no cards left and passes.`
        : `${nameOf(game, event.player)} passed.`
    case "Struggle": {
      const { record } = event
      return record.winner === null
        ? `Power struggle ${record.number}: ${record.region} falls into unrest.`
        : `Power struggle ${record.number}: the ${FACTION_NAME[record.winner].many} seize ${record.region}.`
    }
    case "Ended":
      return event.result.ending === "Invasion" ? "France invades a divided Britain." : "A new monarch is crowned."
  }
}

export const ordinal = (n: number): string => {
  const suffix =
    n % 10 === 1 && n % 100 !== 11
      ? "st"
      : n % 10 === 2 && n % 100 !== 12
        ? "nd"
        : n % 10 === 3 && n % 100 !== 13
          ? "rd"
          : "th"
  return `${n}${suffix}`
}
