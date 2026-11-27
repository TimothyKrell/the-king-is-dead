import type { Html } from "@effect/ui/html"
import { completeSets, FACTIONS, type GameResult, type GameView, type RoomView, type StruggleRecord } from "@kid/game"
import { nine, sprite, three } from "../../domain/Sprites.ts"
import { CARD_INFO, describeEvent, FACTION_COLOR, FACTION_NAME, ordinal, warrior } from "../../domain/Text.ts"
import { RoomMessage, type RoomModel, type Stage, type Toast } from "../RoomModel.ts"
import { Avatar, avatarOf, FactionCount } from "./Hud.ts"

type H = Html.H<RoomMessage>

export const Toasts = (h: H, room: RoomView, toasts: ReadonlyArray<Toast>) =>
  h.div
    .class("toasts")
    .attr("aria-live", "polite")
    .children(
      toasts.slice(-2).map((toast) =>
        h.div
          .key(String(toast.id))
          .class("toast", `toast-${toast.tone}`)
          .children(toast.player !== null && Avatar(h, avatarOf(room, toast.player)), h.span.children(toast.text))
      )
    )

const StruggleStage = (h: H, game: GameView, record: StruggleRecord) => {
  const present = FACTIONS.filter((faction) => record.counts[faction] > 0)
  const unrest = game.struggles.filter(
    (struggle) => struggle.number <= record.number && struggle.winner === null
  ).length
  return h.div
    .class("stage-card struggle")
    .style(nine("ui/banner", 0.42))
    .children(
      h.div.class("stage-kicker").children(`${ordinal(record.number)} power struggle`),
      h.div
        .class("stage-region")
        .style(three(`ui/ribbon-${record.winner === null ? "black" : FACTION_COLOR[record.winner]}`, 54))
        .children(record.region),
      h.div.class("fight").children(
        present.length === 0
          ? h.p.class("fight-empty").children("No one is here to claim it.")
          : present.map((faction) =>
              h.div
                .key(faction)
                .class(
                  "fight-side",
                  record.winner === faction && "winner",
                  record.winner !== null && record.winner !== faction && "loser"
                )
                .children(
                  h.div.class("fight-units").children(
                    Array.from({ length: Math.min(record.counts[faction], 4) }, (_, i) =>
                      h.div
                        .key(String(i))
                        .class("sprite fight-unit")
                        .style(sprite(warrior(faction, "attack"), { delay: `-${i * 130}ms` }))
                    )
                  ),
                  h.div
                    .class(`fight-count faction-text-${FACTION_COLOR[faction]}`)
                    .children(String(record.counts[faction])),
                  h.div.class("fight-name").children(FACTION_NAME[faction].many)
                )
            )
      ),
      h.div.class("verdict").children(
        record.winner === null
          ? [
              h.div
                .key("boom")
                .class("sprite verdict-art")
                .style(sprite("fx/explosion-2", { once: true, delay: "1400ms" })),
              h.strong.key("text").children(`${record.region} falls into unrest`),
              h.span
                .key("sub")
                .class(unrest >= 3 ? "danger" : "")
                .children(
                  unrest >= 3
                    ? "Three regions in unrest: France invades!"
                    : `Unrest ${unrest} of 3. At 3, France invades.`
                )
            ]
          : [
              h.div
                .key("castle")
                .class("verdict-art castle-drop")
                .style(sprite(`buildings/castle-${FACTION_COLOR[record.winner]}`)),
              h.strong.key("text").children(`The ${FACTION_NAME[record.winner].many} seize ${record.region}!`),
              h.span.key("sub").children("Its followers return to the supply.")
            ]
      ),
      h.span.class("tap-hint").children("Tap to continue")
    )
}

const teamLabel = (index: number) => (index % 2 === 0 ? "Team Crown" : "Team Sword")

const EndingStage = (h: H, room: RoomView, game: GameView, result: GameResult, you: string | null) => {
  const coronation = result.ending === "Coronation"
  const winners = game.players.filter((player) => result.winners.includes(player.id))
  const youWon = you !== null && result.winners.includes(you)
  const headline = coronation
    ? winners.length === 1
      ? `Long live ${winners[0]!.name}!`
      : `${winners.map((player) => player.name).join(" & ")} take the crown!`
    : `${winners.map((player) => player.name).join(" & ")} ${winners.length === 1 ? "leads" : "lead"} the resistance!`
  return h.div
    .class("stage-card ending", coronation ? "coronation" : "invasion")
    .style(nine("ui/banner", 0.42))
    .children(
      coronation
        ? h.div
            .class("ending-art")
            .children(
              h.div.class("ending-crown").children("♛"),
              h.div.class("castle ending-castle").style(sprite(`buildings/castle-${FACTION_COLOR[result.ranking[0]!]}`))
            )
        : h.div
            .class("ending-art")
            .children(
              h.div.class("sprite ending-boom").style(sprite("fx/explosion-1")),
              h.div.class("sprite ending-boom b").style(sprite("fx/explosion-2", { delay: "-300ms" })),
              h.div.class("sprite ending-lancer").style(sprite("units/lancer-idle-black"))
            ),
      h.div.class("stage-kicker").children(coronation ? "Coronation" : "The French invade"),
      h.h2.class("ending-title").children(headline),
      youWon && h.div.class("you-won").children(coronation ? "You won the throne!" : "You won!"),
      h.p.class("ending-reason").children(result.decidedBy),
      coronation &&
        h.ol.class("ranking").children(
          result.ranking.map((faction, i) =>
            h.li
              .key(faction)
              .class(`faction-text-${FACTION_COLOR[faction]}`)
              .children(
                `${ordinal(i + 1)}: ${FACTION_NAME[faction].many}, ${result.regionsControlled[faction]} ${result.regionsControlled[faction] === 1 ? "region" : "regions"}`
              )
          )
        ),
      h.table.class("standings").children(
        h.thead.children(
          h.tr.children(
            h.th.children("Player"),
            FACTIONS.map((faction) =>
              h.th.key(faction).class(`faction-text-${FACTION_COLOR[faction]}`).children(FACTION_NAME[faction].many)
            ),
            h.th.children("Sets")
          )
        ),
        h.tbody.children(
          game.players.map((player, index) => {
            const standing = result.standings.find((entry) => entry.player === player.id)
            return h.tr
              .key(player.id)
              .class(result.winners.includes(player.id) && "winner")
              .children(
                h.td.children(
                  h.span
                    .class("standing-name")
                    .children(
                      Avatar(h, avatarOf(room, player.id)),
                      player.name,
                      game.teams && h.small.children(teamLabel(index))
                    )
                ),
                FACTIONS.map((faction) => h.td.key(faction).children(String(player.court[faction]))),
                h.td.children(String(standing?.sets ?? completeSets(player.court)))
              )
          })
        )
      ),
      h.div
        .class("action-buttons")
        .children(
          h.button
            .class("btn btn-ghost dark")
            .attrs({ type: "button" })
            .on("click", RoomMessage.ClickedCloseEnding())
            .children("View board"),
          h.button
            .class("btn btn-gold")
            .attrs({ type: "button" })
            .on("click", RoomMessage.ClickedRematch())
            .children("Play again")
        )
    )
}

export const StageView = (h: H, model: RoomModel, room: RoomView, game: GameView) => {
  const head: Stage | undefined = model.stage[0]
  const showEnding = game.result !== null && !model.endingDismissed && (head === undefined || head._tag === "Ending")
  if (head?._tag === "Struggle") {
    return h.div
      .class("stage")
      .attrs({ role: "dialog", "aria-label": "Power struggle" })
      .on("click", RoomMessage.ClickedStage())
      .children(StruggleStage(h, game, head.record))
  }
  if (showEnding) {
    return h.div
      .class("stage stage-ending")
      .attrs({ role: "dialog", "aria-label": "Game over" })
      .children(EndingStage(h, room, game, game.result!, model.you))
  }
  return null
}

const RULES: ReadonlyArray<readonly [string, string]> = [
  [
    "Goal",
    "Followers in your court decide the winner. At the end, the most powerful faction crowns whoever has the most of its followers."
  ],
  [
    "Your turn",
    "Play one card and resolve it, then summon any follower from the board to your court. Or pass. You only get these eight cards all game."
  ],
  [
    "Power struggles",
    "When every player passes in a row, the region in the lowest-numbered face-up space on the track is decided. The faction with the most followers there takes control. A tie, or an empty region, becomes unstable. Its followers return to the supply."
  ],
  ["Resolved regions", "No follower can be placed or moved into a region with a control or instability disc."],
  [
    "Invasion",
    "If three regions become unstable, France invades and the game ends at once. The player with the most complete sets (one follower of each faction) wins. Ties go to whoever played a card most recently."
  ],
  [
    "Coronation",
    "After all eight struggles, factions rank by regions controlled, with ties going to the faction that won a struggle most recently. Most followers of the top faction wins; then the second faction; then whoever played all their cards first."
  ],
  [
    "Four players",
    "Players sitting opposite are a team. In an invasion, teammates combine courts. In a coronation, the crowned player's teammate wins too. No table talk!"
  ]
]

export const PanelView = (h: H, model: RoomModel, room: RoomView, game: GameView | null) => {
  if (model.panel === "None") return null
  const body =
    model.panel === "Rules"
      ? h.dl.class("rules").children(
          RULES.flatMap(([term, text]) => [h.dt.key(`t-${term}`).children(term), h.dd.key(`d-${term}`).children(text)]),
          h.dt.children("Cards"),
          h.dd.children(
            h.ul.class("rules-list").children(
              Object.values(CARD_INFO)
                .filter((info, i, all) => all.findIndex((other) => other.name === info.name) === i)
                .map((info) => h.li.key(info.name).children(h.strong.children(`${info.name}: `), info.rules.join(" ")))
            )
          )
        )
      : model.panel === "Chronicle"
        ? game === null || game.log.length === 0
          ? h.p.children("Nothing has happened yet.")
          : h.ul
              .class("chronicle")
              .children(
                game.log
                  .toReversed()
                  .map((event) =>
                    h.li
                      .key(String(event.seq))
                      .class(`log-${event._tag.toLowerCase()}`)
                      .children(describeEvent(game, event))
                  )
              )
        : game === null
          ? h.p.children("The game hasn't started.")
          : h.div.class("courts").children(
              game.players.map((player) =>
                h.section
                  .key(player.id)
                  .class("court-card")
                  .children(
                    h.div
                      .class("player-head")
                      .children(Avatar(h, avatarOf(room, player.id)), h.strong.children(player.name)),
                    h.div
                      .class("court")
                      .children(
                        FACTIONS.map((faction) =>
                          FactionCount(h, faction, player.court[faction], FACTION_NAME[faction].many)
                        )
                      ),
                    h.p
                      .class("court-sets")
                      .children(
                        `${completeSets(player.court)} complete ${completeSets(player.court) === 1 ? "set" : "sets"} · ${player.handCount} cards in hand`
                      ),
                    player.discard !== null &&
                      player.discard.length > 0 &&
                      h.p
                        .class("court-played")
                        .children(`Played: ${player.discard.map((card) => CARD_INFO[card.kind].name).join(", ")}`)
                  )
              )
            )
  return h.div.class("panel-layer").children(
    h.div.class("panel-backdrop").on("click", RoomMessage.ClickedPanel({ panel: "None" })),
    h.section
      .class("panel")
      .style(nine("ui/paper", 0.45))
      .attrs({ role: "dialog", "aria-label": model.panel })
      .children(
        h.div.class("panel-head").children(
          h.h2.children(model.panel),
          h.button
            .class("btn btn-ghost dark")
            .attrs({ type: "button" })
            .on("click", RoomMessage.ClickedPanel({ panel: "None" }))
            .children("Close")
        ),
        h.div.class("panel-body").children(body)
      )
  )
}
