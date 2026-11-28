import type { Html } from "@effect/ui/html"
import { MAX_PLAYERS, MIN_PLAYERS, type RoomView } from "@kid/game"
import { nine, sprite, three } from "../../domain/Sprites.ts"
import { RoomMessage, type RoomModel } from "../RoomModel.ts"
import { Avatar } from "./Hud.ts"

type H = Html.H<RoomMessage>

const STEPS: ReadonlyArray<string> = [
  "Britain's eight regions will each be decided by a power struggle, in the order shown on the track.",
  "On your turn, play one of your eight cards to place, move or swap followers, then summon a follower to your court. Or pass.",
  "When everyone passes in a row, the next region goes to the faction with the most followers there. A tie means unrest.",
  "Three regions in unrest and France invades: most complete sets of followers wins.",
  "Otherwise the faction holding the most regions crowns whoever has the most of its followers."
]

export const LobbyView = (h: H, model: RoomModel, room: RoomView) => {
  const isHost = room.hostId !== null && room.hostId === model.you
  const seated = room.seats.some((seat) => seat.id === model.you)
  const count = room.seats.length
  const canStart = isHost && count >= MIN_PLAYERS && count <= MAX_PLAYERS
  return h.main.class("lobby").children(
    h.section
      .class("lobby-card")
      .style(nine("ui/banner", 0.42))
      .children(
        h.div.class("lobby-title").style(three("ui/ribbon-yellow", 56)).children("Gather your court"),
        h.p.class("lobby-invite").children("Send friends the link, or have them enter the room code."),
        h.button
          .class("big-code")
          .attrs({ type: "button" })
          .on("click", RoomMessage.ClickedShare())
          .children(
            h.span.class("big-code-text").children(room.code),
            h.span.class("big-code-hint").children(model.shared ? "Link copied!" : "Tap to share the invite link")
          ),
        h.ol.class("seats").children(
          Array.from({ length: MAX_PLAYERS }, (_, index) => {
            const seat = room.seats[index]
            if (seat === undefined) {
              return h.li
                .key(`empty-${index}`)
                .class("seat empty")
                .children(
                  h.span.class("seat-number").children(String(index + 1)),
                  h.span.class("seat-wait").children(index < MIN_PLAYERS ? "Waiting for a player…" : "Open seat")
                )
            }
            const online = room.online.includes(seat.id)
            return h.li
              .key(seat.id)
              .class("seat", seat.id === model.you && "you", count === 4 && `team-${index % 2}`)
              .children(
                h.span.class("seat-number").children(String(index + 1)),
                Avatar(h, seat.avatar),
                h.span
                  .class("seat-name")
                  .children(
                    h.strong.children(seat.name),
                    h.small.children(
                      [
                        seat.id === room.hostId ? "host" : null,
                        seat.id === model.you ? "you" : null,
                        seat.ai ? "AI · casual" : online ? null : "offline",
                        count === 4 ? (index % 2 === 0 ? "Team Crown" : "Team Sword") : null
                      ]
                        .filter((part) => part !== null)
                        .join(" · ")
                    )
                  ),
                isHost &&
                  h.span.class("seat-tools").children(
                    h.button
                      .class("icon-btn")
                      .attrs({ type: "button", "aria-label": `Move ${seat.name} up` })
                      .disabled(index === 0)
                      .on("click", RoomMessage.ClickedMoveSeat({ player: seat.id, offset: -1 }))
                      .children("▲"),
                    h.button
                      .class("icon-btn")
                      .attrs({ type: "button", "aria-label": `Move ${seat.name} down` })
                      .disabled(index === count - 1)
                      .on("click", RoomMessage.ClickedMoveSeat({ player: seat.id, offset: 1 }))
                      .children("▼"),
                    seat.id !== model.you &&
                      h.button
                        .class("icon-btn danger")
                        .attrs({ type: "button", "aria-label": `Remove ${seat.name}` })
                        .on("click", RoomMessage.ClickedKick({ player: seat.id }))
                        .children("✕")
                  )
              )
          })
        ),
        isHost &&
          count < MAX_PLAYERS &&
          h.button
            .class("btn btn-blue")
            .attrs({ type: "button" })
            .on("click", RoomMessage.ClickedAddAi())
            .children("Add AI"),
        count === 4 &&
          h.p
            .class("lobby-note")
            .children(
              "Four players play in teams: seats 1 and 3 against seats 2 and 4. Teammates sit opposite and may not share plans."
            ),
        !seated && h.p.class("lobby-note").children("This room is full. You can watch the game."),
        isHost
          ? h.div.class("start-row").children(
              h.label.class("start-player").children(
                h.span.children("First player"),
                h.select
                  .value(model.startPlayer === null ? "random" : String(model.startPlayer))
                  .on("change", ({ value }) => RoomMessage.ChangedStartPlayer({ value }))
                  .children(
                    h.option.attr("value", "random").children("Random"),
                    room.seats.map((seat, index) =>
                      h.option.key(seat.id).attr("value", String(index)).children(seat.name)
                    )
                  )
              ),
              h.button
                .class("btn btn-gold big", canStart && "glow")
                .attrs({ type: "button" })
                .disabled(!canStart)
                .on("click", RoomMessage.ClickedStart())
                .children(count < MIN_PLAYERS ? "Need 2 players" : `Start with ${count}`)
            )
          : seated && h.p.class("lobby-note").children("Waiting for the host to start the game…"),
        h.div
          .class("lobby-footer")
          .children(
            seated &&
              h.button
                .class("btn btn-ghost")
                .attrs({ type: "button" })
                .on("click", RoomMessage.ClickedLeave())
                .children("Leave seat"),
            h.button
              .class("btn btn-ghost")
              .attrs({ type: "button" })
              .on("click", RoomMessage.ClickedHome())
              .children("Main menu")
          )
      ),
    h.section
      .class("how-to")
      .style(nine("ui/paper", 0.45))
      .children(
        h.div
          .class("how-to-art")
          .children(
            h.div.class("sprite").style(sprite("units/warrior-idle-blue")),
            h.div.class("sprite").style(sprite("units/warrior-idle-red", { delay: "-200ms" })),
            h.div.class("sprite").style(sprite("units/warrior-idle-yellow", { delay: "-400ms" }))
          ),
        h.h2.children("How to play"),
        h.ol.children(STEPS.map((step, i) => h.li.key(String(i)).children(step)))
      )
  )
}
