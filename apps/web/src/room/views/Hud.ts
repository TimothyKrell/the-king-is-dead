import type { Html } from "@effect/ui/html"
import { FACTIONS, REGIONS, type GameView, type RoomView } from "@kid/game"
import type { Draft, Step } from "../../domain/Draft.ts"
import { SPOTS } from "../../domain/Layout.ts"
import { nine, sprite, three } from "../../domain/Sprites.ts"
import { CARD_INFO, FACTION_COLOR, FACTION_NAME, warrior } from "../../domain/Text.ts"
import { RoomMessage, type Fx, type RoomModel } from "../RoomModel.ts"
import type { Board } from "./Board.ts"

type H = Html.H<RoomMessage>

export const avatarOf = (room: RoomView, player: string): number =>
  room.seats.find((seat) => seat.id === player)?.avatar ?? 0

export const Avatar = (h: H, avatar: number, size: "small" | "large" = "small") =>
  h.div.class("avatar", `avatar-${size}`).style({ backgroundImage: `url("/assets/ts/avatars/${avatar + 1}.png")` })

export const FactionCount = (h: H, faction: (typeof FACTIONS)[number], count: number, title: string) =>
  h.span
    .class("faction-count", `faction-${FACTION_COLOR[faction]}`, count === 0 && "zero")
    .attr("title", title)
    .children(
      h.span.class("sprite faction-count-unit").style(sprite(warrior(faction))),
      h.span.class("faction-count-n").children(String(count))
    )

export const TopBar = (h: H, model: RoomModel, room: RoomView) =>
  h.header.class("topbar").children(
    h.button
      .class("brand")
      .attrs({ type: "button", "aria-label": "Leave to the main menu" })
      .on("click", RoomMessage.ClickedHome())
      .children(h.span.class("brand-crown").children("♛"), h.span.class("brand-name").children("The King is Dead")),
    h.button
      .class("room-code")
      .attrs({ type: "button", title: "Copy the invite link" })
      .on("click", RoomMessage.ClickedShare())
      .children(
        h.span.class("dot", `dot-${model.connection.toLowerCase()}`).attr("title", model.connection),
        model.shared ? "Copied!" : h.span.children(h.span.class("room-word").children("Room "), room.code)
      ),
    h.nav.class("topbar-actions").children(
      h.button
        .class("chip-button")
        .attrs({ type: "button" })
        .on("click", RoomMessage.ClickedPanel({ panel: "Courts" }))
        .children("Courts"),
      h.button
        .class("chip-button")
        .attrs({ type: "button" })
        .on("click", RoomMessage.ClickedPanel({ panel: "Chronicle" }))
        .children("Log"),
      h.button
        .class("chip-button")
        .attrs({ type: "button" })
        .on("click", RoomMessage.ClickedPanel({ panel: "Rules" }))
        .children("Rules")
    )
  )

export const Supply = (h: H, board: Board) =>
  h.div
    .class("supply")
    .attr("aria-label", "Followers in the supply")
    .children(
      h.span.class("label").children("Supply"),
      FACTIONS.map((faction) =>
        FactionCount(
          h,
          faction,
          board.supply[faction],
          `${board.supply[faction]} ${FACTION_NAME[faction].adjective} in the supply`
        )
      )
    )

export const Track = (h: H, board: Board, step: Step | null, draft: Draft | null, fx: ReadonlyArray<Fx>) => {
  const contested = board.track.findIndex((slot) => !slot.resolved)
  const flashing = fx.flatMap((effect) => (effect._tag === "Slots" ? [effect.a, effect.b] : []))
  return h.section
    .class("track")
    .attr("aria-label", "Order of power struggles")
    .children(
      h.div.class("track-title").children("Order of power struggles"),
      h.ol.class("track-slots").children(
        board.track.map((slot, index) => {
          const control = board.regions[slot.region].control
          const eligible = step?._tag === "Slot" && step.eligible.includes(index)
          const picked = draft?.slots.includes(index) ?? false
          return h.li.key(String(index)).children(
            h.button
              .class(
                "slot",
                slot.resolved ? "resolved" : "face-up",
                index === contested && "next",
                eligible && "eligible",
                step?._tag === "Slot" && !eligible && !picked && "dim",
                picked && "picked",
                flashing.includes(index) && "flash"
              )
              .attrs({
                type: "button",
                "aria-label": `Struggle ${index + 1}: ${slot.region}${slot.resolved ? " (resolved)" : ""}${slot.negotiatedBy !== null ? ", sealed" : ""}`
              })
              .disabled(!eligible)
              .on("click", RoomMessage.ClickedSlot({ slot: index }))
              .children(
                h.span.class("slot-number").children(String(index + 1)),
                h.span
                  .class("slot-name")
                  .children(
                    h.span.class("long").children(slot.region),
                    h.span.class("short").children(SPOTS[slot.region].short)
                  ),
                control?._tag === "Controlled"
                  ? h.span.class("slot-result").style(sprite(`buildings/castle-${FACTION_COLOR[control.faction]}`))
                  : control?._tag === "Unstable"
                    ? h.span.class("slot-result sprite").style(sprite("fx/fire-1"))
                    : index === contested
                      ? h.span.class("slot-next").children("Next")
                      : null,
                slot.negotiatedBy !== null && h.span.class("seal small").attr("title", "Sealed by a negotiation disc")
              )
          )
        })
      )
    )
}

/** Players who passed since the last action, newest last. */
export const passedPlayers = (game: GameView): ReadonlyArray<string> =>
  Array.from({ length: game.passes }, (_, k) => {
    const index = (game.current - game.passes + k + game.players.length * 2) % game.players.length
    return game.players[index]!.id
  })

export const TurnBanner = (h: H, room: RoomView, game: GameView, you: string | null) => {
  if (game.result !== null) return null
  const current = game.players[game.current]!
  const mine = current.id === you
  const contested = game.track.find((slot) => !slot.resolved)
  const last = game.passes === game.players.length - 1
  return h.section
    .class("turn", mine && "turn-mine")
    .attr("aria-live", "polite")
    .children(
      h.div
        .class("turn-main")
        .children(
          Avatar(h, avatarOf(room, current.id)),
          h.div
            .class("turn-text")
            .children(
              h.strong.children(mine ? "Your turn" : `${current.name}'s turn`),
              h.span.children(
                mine
                  ? "Play a card or pass."
                  : room.seats.some((seat) => seat.id === current.id && seat.ai)
                    ? "AI is thinking…"
                    : "Waiting for their move…"
              )
            )
        ),
      h.div.class("passes", last && "passes-last").children(
        h.div
          .class("pass-dots")
          .attr("aria-label", `${game.passes} of ${game.players.length} players have passed in a row`)
          .children(game.players.map((player, i) => h.span.key(player.id).class("pass-dot", i < game.passes && "on"))),
        h.span
          .class("passes-text")
          .children(
            contested === undefined
              ? ""
              : last
                ? `If ${mine ? "you pass" : `${current.name} passes`}, ${contested.region} is decided now.`
                : `When all ${game.players.length} pass in a row, ${contested.region} is decided.`
          )
      )
    )
}

const teamName = (index: number) => (index % 2 === 0 ? "Team Crown" : "Team Sword")

export const Players = (h: H, room: RoomView, game: GameView, you: string | null) => {
  const passed = passedPlayers(game)
  return h.section
    .class("players")
    .attr("aria-label", "Players")
    .children(
      game.players.map((player, index) => {
        const online = room.online.includes(player.id)
        const current = index === game.current && game.result === null
        return h.article
          .key(player.id)
          .class("player", current && "current", player.id === you && "you", game.teams && `team-${index % 2}`)
          .children(
            h.div
              .class("player-head")
              .children(
                Avatar(h, avatarOf(room, player.id)),
                h.div
                  .class("player-name")
                  .children(
                    h.strong.children(player.id === you ? `${player.name} (you)` : player.name),
                    h.span
                      .class("player-meta")
                      .children(
                        game.teams && h.span.class("team-tag").children(teamName(index)),
                        room.seats.some((seat) => seat.id === player.id && seat.ai) &&
                          h.span.class("team-tag").children("AI"),
                        !online && h.span.class("offline").children("offline"),
                        passed.includes(player.id) && h.span.class("passed").children("passed"),
                        current && h.span.class("acting").children("acting")
                      )
                  )
              ),
            h.div
              .class("court")
              .attr("aria-label", "Court")
              .children(
                FACTIONS.map((faction) =>
                  FactionCount(
                    h,
                    faction,
                    player.court[faction],
                    `${player.court[faction]} ${FACTION_NAME[faction].adjective} in ${player.name}'s court`
                  )
                )
              ),
            h.div
              .class("player-cards")
              .children(
                h.span
                  .class("cards-left")
                  .attr("title", "Cards left in hand")
                  .children(h.span.class("mini-card"), `${player.handCount}`),
                player.discardTop !== null &&
                  h.span
                    .class("last-card")
                    .attr("title", "Last card played")
                    .children(CARD_INFO[player.discardTop].name)
              )
          )
      })
    )
}

export const Banner = (h: H, text: string, color: "blue" | "red" | "yellow" | "purple" | "black", height = 40) =>
  h.div
    .class("banner-ribbon")
    .style(three(`ui/ribbon-${color}`, height))
    .children(text)

export const PaperPanel = (h: H) => h.div.class("paper").style(nine("ui/paper", 0.5))

export { REGIONS }
