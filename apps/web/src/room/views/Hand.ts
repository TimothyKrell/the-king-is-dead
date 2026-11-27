import type { Html } from "@effect/ui/html"
import { FACTIONS, SUPPORT_FACTION, type Card, type GameView } from "@kid/game"
import type { Draft, Step } from "../../domain/Draft.ts"
import { nine, sprite } from "../../domain/Sprites.ts"
import { CARD_INFO, describePick, FACTION_NAME, followers } from "../../domain/Text.ts"
import { RoomMessage, type RoomModel } from "../RoomModel.ts"

type H = Html.H<RoomMessage>

export const CardFace = (h: H, card: Card, options: { readonly playable: boolean; readonly selected?: boolean }) => {
  const info = CARD_INFO[card.kind]
  return h.button
    .key(card.id)
    .class("card", `card-${info.color}`, options.playable && "playable", options.selected === true && "selected")
    .attrs({ type: "button", "aria-label": `${info.name}: ${info.short}` })
    .style(nine("ui/paper", 0.32))
    .on("click", RoomMessage.ClickedCard({ card: card.id }))
    .children(
      h.span.class("card-title", `card-title-${info.color}`).children(info.name),
      h.span.class("card-art").children(h.span.class("sprite card-unit").style(sprite(info.art))),
      h.span.class("card-short").children(info.short)
    )
}

const choicesSummary = (game: GameView, draft: Draft): ReadonlyArray<string> => {
  const lines: Array<string> = []
  const supported = SUPPORT_FACTION[draft.kind]
  if (supported !== undefined && draft.region !== null) {
    lines.push(`${followers(supported, Math.min(2, game.supply[supported]))} → ${draft.region}`)
  }
  for (const faction of FACTIONS) {
    const region = draft.assemble[faction]
    if (region !== null) lines.push(`${FACTION_NAME[faction].adjective} → ${region}`)
  }
  if (draft.slots.length > 0) {
    lines.push(`Swap struggles ${draft.slots.map((slot) => `${slot + 1} (${game.track[slot]!.region})`).join(" ↔ ")}`)
  }
  if (draft.disc !== null) lines.push(`Seal ${draft.disc}`)
  if (draft.kind === "Manoeuvre" && draft.picks.length > 0) {
    lines.push(draft.picks.map(describePick).join(" ↔ "))
  }
  if (draft.kind === "Outmanoeuvre" && draft.picks.length > 0) {
    const [single, ...group] = draft.picks
    lines.push(
      `${describePick(single!)}${group.length > 0 ? ` ↔ ${group.map((pick) => FACTION_NAME[pick.faction].adjective).join(" + ")} in ${group[0]!.region}` : ""}`
    )
  }
  if (draft.summon !== null) lines.push(`Summon: ${describePick(draft.summon)}`)
  return lines
}

const ActionPanel = (h: H, game: GameView, draft: Draft, step: Step) => {
  const info = CARD_INFO[draft.kind]
  const summary = choicesSummary(game, draft)
  const prompt = step._tag === "Ready" ? "Ready. Confirm to play this card." : step.prompt
  const note = step._tag === "Ready" || step._tag === "Summon" ? step.note : null
  return h.section
    .class("action-panel")
    .style(nine("ui/wood", 0.32))
    .attr("aria-live", "polite")
    .children(
      h.div
        .class("action-head")
        .children(
          h.span.class("sprite action-unit").style(sprite(info.art)),
          h.div.children(h.div.class("action-title").children(info.name), h.p.class("action-prompt").children(prompt))
        ),
      note !== null && h.p.class("action-note").children(note),
      step._tag === "Disc" &&
        h.div
          .class("disc-choices")
          .children(
            step.options.map((region) =>
              h.button
                .key(region)
                .class("btn btn-blue")
                .attrs({ type: "button" })
                .on("click", RoomMessage.ClickedDisc({ region }))
                .children(`Seal ${region}`)
            )
          ),
      summary.length > 0 &&
        h.ul.class("action-summary").children(summary.map((line, i) => h.li.key(String(i)).children(line))),
      h.div.class("action-buttons").children(
        h.button
          .class("btn btn-ghost")
          .attrs({ type: "button" })
          .on("click", RoomMessage.ClickedCancel())
          .children("Cancel"),
        h.button
          .class("btn btn-ghost")
          .attrs({ type: "button" })
          .on("click", RoomMessage.ClickedBack())
          .disabled(summary.length === 0)
          .children("Back"),
        h.button
          .class("btn btn-gold", step._tag === "Ready" && "glow")
          .attrs({ type: "button" })
          .disabled(step._tag !== "Ready")
          .on("click", RoomMessage.ClickedConfirm())
          .children("Play card")
      )
    )
}

const PassPanel = (h: H, game: GameView) => {
  const contested = game.track.find((slot) => !slot.resolved)
  const last = game.passes === game.players.length - 1
  return h.section
    .class("action-panel pass-panel")
    .style(nine("ui/wood", 0.32))
    .children(
      h.div.class("action-title").children("Pass this turn?"),
      h.p
        .class("action-prompt")
        .children(
          last && contested !== undefined
            ? `Everyone else has passed. If you pass, the power struggle in ${contested.region} happens right away.`
            : "You keep your cards. If every player passes in a row, the next power struggle happens."
        ),
      h.div.class("action-buttons").children(
        h.button
          .class("btn btn-ghost")
          .attrs({ type: "button" })
          .on("click", RoomMessage.ClickedCancelPass())
          .children("Back"),
        h.button
          .class("btn btn-red")
          .attrs({ type: "button" })
          .on("click", RoomMessage.ClickedConfirmPass())
          .children(last ? "Pass and resolve" : "Pass")
      )
    )
}

const CardDetail = (h: H, card: Card, canPlay: boolean) => {
  const info = CARD_INFO[card.kind]
  return h.section
    .class("card-detail")
    .style(nine("ui/paper", 0.45))
    .children(
      h.div
        .class("action-head")
        .children(
          h.span.class("sprite action-unit").style(sprite(info.art)),
          h.div.class("action-title dark").children(info.name)
        ),
      h.ul.class("rules-list").children(info.rules.map((rule, i) => h.li.key(String(i)).children(rule))),
      h.p.class("action-note dark").children(canPlay ? "" : "You can play cards on your turn."),
      h.div
        .class("action-buttons")
        .children(
          h.button
            .class("btn btn-ghost dark")
            .attrs({ type: "button" })
            .on("click", RoomMessage.ClickedCancel())
            .children("Close")
        )
    )
}

export const HandDock = (h: H, model: RoomModel, game: GameView, step: Step | null) => {
  const you = model.you
  const me = game.players.find((player) => player.id === you)
  if (me === undefined || me.hand === null) {
    return h.footer.class("dock").children(h.p.class("watching").children("You are watching this game."))
  }
  if (game.result !== null) return null
  const myTurn = game.players[game.current]!.id === you
  const inspecting = model.inspecting === null ? undefined : me.hand.find((card) => card.id === model.inspecting)
  return h.footer.class("dock", myTurn && "dock-turn").children(
    model.draft !== null && step !== null
      ? ActionPanel(h, game, model.draft, step)
      : model.confirmingPass
        ? PassPanel(h, game)
        : inspecting !== undefined
          ? CardDetail(h, inspecting, myTurn)
          : null,
    h.div.class("hand-row").children(
      h.div
        .class("hand")
        .attr("aria-label", "Your hand")
        .children(
          me.hand.length === 0
            ? h.p.class("empty-hand").children("You have played all your cards.")
            : me.hand.map((card) =>
                CardFace(h, card, {
                  playable: myTurn,
                  selected: model.draft?.card === card.id || model.inspecting === card.id
                })
              )
        ),
      myTurn &&
        model.draft === null &&
        h.button
          .class("btn btn-red pass-button")
          .attrs({ type: "button" })
          .on("click", RoomMessage.ClickedPass())
          .children("Pass")
    )
  )
}
