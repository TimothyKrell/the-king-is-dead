import type { Html } from "@effect/ui/html"
import {
  FACTIONS,
  REGIONS,
  type Faction,
  type FactionCounts,
  type GameState,
  type Pick as FollowerPick,
  type RegionId
} from "@kid/game"
import { pendingPlacements, type Draft, type Step } from "../../domain/Draft.ts"
import { CLOUDS, FRANCE, MAP, SPOTS } from "../../domain/Layout.ts"
import { sprite, src, three } from "../../domain/Sprites.ts"
import { TERRAIN_REGIONS, TERRAIN_TILES, TILE_SIZE } from "../../domain/Terrain.ts"
import { FACTION_COLOR, FACTION_NAME, warrior } from "../../domain/Text.ts"
import { RoomMessage, type Fx } from "../RoomModel.ts"

type H = Html.H<RoomMessage>

/** The parts of a game the map draws; both a live view and a preview have them. */
export type Board = Pick<GameState, "regions" | "track" | "supply" | "struggles">

export interface BoardInput {
  readonly board: Board
  readonly step: Step | null
  readonly draft: Draft | null
  readonly fx: ReadonlyArray<Fx>
  /** Regions whose contents differ from the live board, while previewing a card. */
  readonly changed: ReadonlyArray<RegionId>
  /** The board already shows the card's effect, so pending placements aren't drawn again. */
  readonly previewing: boolean
}

const u = (n: number) => `${n.toFixed(2)}cqw`

const box = (x: number, y: number, w: number, h: number) => ({
  left: u(x - w / 2),
  top: u(y - h / 2),
  width: u(w),
  height: u(h)
})

export type Standing =
  | { readonly _tag: "Empty" }
  | { readonly _tag: "Lead"; readonly faction: Faction }
  | { readonly _tag: "Tie"; readonly factions: ReadonlyArray<Faction> }

/** Who would take the region if its power struggle happened now. */
export const standingOf = (counts: FactionCounts): Standing => {
  const most = Math.max(...FACTIONS.map((faction) => counts[faction]))
  if (most === 0) return { _tag: "Empty" }
  const leaders = FACTIONS.filter((faction) => counts[faction] === most)
  return leaders.length === 1 ? { _tag: "Lead", faction: leaders[0]! } : { _tag: "Tie", factions: leaders }
}

const samePick = (a: FollowerPick, b: FollowerPick) => a.region === b.region && a.faction === b.faction

const Terrain = (h: H, input: BoardInput) =>
  h.div
    .class("terrain-map")
    .attr("aria-hidden", "true")
    .children(
      // Foam overlaps under the land, as in Pixel Frog's tilemap guide.
      h.div.class("coast-foam-layer").children(
        TERRAIN_TILES.filter((tile) => tile.shore).map((tile) =>
          h.div
            .key(`${tile.x}-${tile.y}`)
            .class("sprite coast-foam")
            .style({
              ...sprite("terrain/foam", { delay: `-${((tile.x * 17 + tile.y * 31) % 16) * 100}ms` }),
              left: u((tile.x + 0.5) * TILE_SIZE),
              top: u((tile.y + 0.5) * TILE_SIZE),
              width: u(TILE_SIZE * 1.5)
            })
        )
      ),
      h.div.class("ground-layer").children(
        TERRAIN_TILES.map((tile) =>
          h.div
            .key(`${tile.x}-${tile.y}`)
            .class("ground-tile")
            .style({
              left: u(tile.x * TILE_SIZE),
              top: u(tile.y * TILE_SIZE),
              width: u(TILE_SIZE),
              height: u(TILE_SIZE),
              backgroundImage: `url("${src(`terrain/ground-${tile.region === "France" ? 4 : SPOTS[tile.region].grass}`)}")`,
              backgroundPosition: `${(tile.column / 3) * 100}% ${(tile.row / 3) * 100}%`
            })
        )
      ),
      h.svg
        .class("territory-overlay")
        .attrs({ viewBox: `0 0 ${MAP.width} ${MAP.height}`, preserveAspectRatio: "none" })
        .children(
          TERRAIN_REGIONS.map(({ region, hit, boundary, inland }) => {
            const eligible = input.step?._tag === "Region" && input.step.eligible.includes(region)
            const next = input.board.track.find((slot) => !slot.resolved)?.region === region
            return h.g
              .key(region)
              .class(
                "territory",
                eligible && "eligible",
                next && "contested",
                input.changed.includes(region) && "changed",
                input.board.regions[region].control?._tag === "Unstable" && "unstable"
              )
              .on("click", RoomMessage.ClickedRegion({ region }))
              .children(
                h.path.class("territory-fill").attrs({ d: hit }),
                h.path.class("territory-inland").attrs({ d: inland }),
                h.path.class("territory-border").attrs({ d: boundary })
              )
          })
        )
    )

const Clouds = (h: H) =>
  h.div
    .class("clouds")
    .attr("aria-hidden", "true")
    .children(
      CLOUDS.map((cloud, i) =>
        h.div
          .key(String(i))
          .class("cloud")
          .style({
            ...sprite(cloud.sprite),
            top: u(cloud.y),
            width: u(cloud.size),
            animationDuration: `${cloud.duration}s`,
            animationDelay: `${cloud.delay}s`
          })
      )
    )

const France = (h: H, board: Board) => {
  const unrest = REGIONS.filter((region) => board.regions[region].control?._tag === "Unstable").length
  return h.div
    .class("france", unrest === 2 && "france-danger")
    .style(box(FRANCE.x, FRANCE.y, FRANCE.w, FRANCE.h))
    .attr("aria-label", `France: ${unrest} of 3 instability discs. At 3, France invades.`)
    .children(
      h.div
        .class("france-label")
        .style(three("ui/ribbon-small-black", 5.2, "cqw"))
        .children("France"),
      h.div.class("france-slots").children(
        [0, 1, 2].map((i) =>
          h.div
            .key(String(i))
            .class("france-slot", i < unrest && "lit")
            .children(i < unrest ? h.div.class("sprite fire").style(sprite("fx/fire-3")) : h.div.class("france-empty"))
        )
      ),
      h.div.class("france-caption").children(unrest === 2 ? "One more unrest and France invades!" : "Unrest")
    )
}

const Cluster = (
  h: H,
  region: RegionId,
  faction: Faction,
  count: number,
  state: {
    readonly eligible: boolean
    readonly picked: string | null
    readonly leading: boolean
    readonly dim: boolean
  }
) => {
  const pick = { region, faction }
  const label = `${count} ${FACTION_NAME[faction].adjective} in ${region}`
  return h.button
    .key(faction)
    .class(
      "cluster",
      `faction-${FACTION_COLOR[faction]}`,
      state.eligible && "eligible",
      state.picked !== null && "picked",
      state.leading && "leading",
      state.dim && "dim",
      count === 0 && "none"
    )
    .attrs({ type: "button", "aria-label": label, tabindex: state.eligible ? "0" : "-1" })
    .disabled(!state.eligible)
    .on("click", RoomMessage.ClickedFollower({ pick }))
    .children(
      h.div
        .class("sprite cluster-unit")
        .style(sprite(warrior(faction), { delay: `-${(region.length * 37 + faction.length * 53) % 800}ms` })),
      h.span.class("cluster-count").children(String(count)),
      state.picked !== null && h.span.class("pick-badge").children(state.picked)
    )
}

const Island = (h: H, input: BoardInput, region: RegionId) => {
  const { board, step, draft } = input
  const spot = SPOTS[region]
  const state = board.regions[region]
  const control = state.control
  const slot = board.track.findIndex((candidate) => candidate.region === region)
  const contested = board.track.findIndex((candidate) => !candidate.resolved)
  const isContested = slot === contested && control === null
  const sealed = slot >= 0 && board.track[slot]!.negotiatedBy !== null
  const standing = standingOf(state.followers)

  const regionEligible = step?._tag === "Region" && step.eligible.includes(region)
  const choosingRegion = step?._tag === "Region"
  const followerStep = step?._tag === "Follower" || step?._tag === "Summon" ? step : null
  const picks = draft?.picks ?? []
  const summon = draft?.summon ?? null
  const ghosts =
    draft === null || input.previewing
      ? []
      : pendingPlacements(board as GameState, draft).filter((ghost) => ghost.region === region)
  const pulsing = input.fx.some((fx) => (fx._tag === "Pulse" || fx._tag === "Spawn") && fx.region === region)
  const blasted = input.fx.find(
    (fx): fx is Extract<Fx, { _tag: "Blast" }> => fx._tag === "Blast" && fx.region === region
  )
  const ribbon =
    control?._tag === "Controlled" ? FACTION_COLOR[control.faction] : control?._tag === "Unstable" ? "black" : "black"

  return h.div
    .key(region)
    .class(
      "island",
      control === null ? "open" : control._tag === "Unstable" ? "unstable" : "controlled",
      isContested && "contested",
      regionEligible && "eligible",
      choosingRegion && !regionEligible && "dim",
      pulsing && "pulse",
      blasted !== undefined && "just-resolved",
      input.changed.includes(region) && "changed"
    )
    .style(box(spot.x, spot.y, spot.w, spot.h))
    .attrs(
      regionEligible ? { role: "button", tabindex: "0", "aria-label": `Choose ${region}` } : { "aria-label": region }
    )
    .on("click", RoomMessage.ClickedRegion({ region }))
    .children(
      spot.decor.map((decor, i) =>
        h.div
          .key(`decor-${i}`)
          .class("sprite decor")
          .style({
            ...sprite(decor.sprite, { delay: `-${i * 300}ms` }),
            left: `${decor.x}%`,
            top: `${decor.y}%`,
            width: u(decor.size)
          })
      ),
      h.div.class("island-head").children(
        h.div
          .class("order", isContested && "order-next", slot < 0 && "order-none")
          .attr("title", `Power struggle number ${slot + 1}`)
          .children(String(slot + 1)),
        h.div
          .class("region-name")
          .style(three(`ui/ribbon-small-${ribbon}`, 5.4, "cqw"))
          .children(region),
        sealed && h.div.class("seal").attr("title", "Sealed by a negotiation disc")
      ),
      control === null
        ? h.div.class("clusters").children(
            FACTIONS.map((faction) => {
              const count = state.followers[faction]
              const pick = { region, faction }
              const pickedAt = picks.findIndex((candidate) => samePick(candidate, pick))
              const doubled = picks.filter((candidate) => samePick(candidate, pick)).length
              const eligible = followerStep?.eligible.some((option) => samePick(option, pick)) ?? false
              const chosen = pickedAt >= 0 || (summon !== null && samePick(summon, pick))
              return Cluster(h, region, faction, count, {
                eligible,
                picked:
                  summon !== null && samePick(summon, pick)
                    ? "court"
                    : pickedAt < 0
                      ? null
                      : doubled > 1
                        ? "×2"
                        : String(pickedAt + 1),
                leading: standing._tag === "Lead" && standing.faction === faction,
                dim: followerStep !== null && !eligible && !chosen && count > 0
              })
            })
          )
        : control._tag === "Controlled"
          ? h.div
              .class("holding")
              .children(
                h.div.class("castle").style(sprite(`buildings/castle-${FACTION_COLOR[control.faction]}`)),
                h.div.class("holding-label").children(`${FACTION_NAME[control.faction].many} hold`)
              )
          : h.div
              .class("holding ruin")
              .children(
                h.div.class("castle tower").style(sprite("buildings/tower-black")),
                h.div.class("sprite flame flame-a").style(sprite("fx/fire-2")),
                h.div.class("sprite flame flame-b").style(sprite("fx/fire-3", { delay: "-400ms" })),
                h.div.class("holding-label").children("Unrest")
              ),
      control === null &&
        h.div
          .class("standing", `standing-${standing._tag.toLowerCase()}`)
          .children(
            standing._tag === "Lead"
              ? [
                  h.span.class(`crown faction-text-${FACTION_COLOR[standing.faction]}`).children("♛"),
                  `${FACTION_NAME[standing.faction].many} lead`
                ]
              : standing._tag === "Tie"
                ? ["⚔ ", "Tied: unrest"]
                : "Empty: unrest"
          ),
      ghosts.map((ghost) =>
        h.div
          .key(`ghost-${ghost.faction}`)
          .class("ghost", `faction-${FACTION_COLOR[ghost.faction]}`)
          .children(h.div.class("sprite ghost-unit").style(sprite(warrior(ghost.faction))), `+${ghost.count}`)
      ),
      blasted !== undefined &&
        h.div
          .class("sprite blast")
          .style(sprite(blasted.winner === null ? "fx/explosion-2" : "fx/explosion-1", { once: true }))
    )
}

const FxLayer = (h: H, fx: ReadonlyArray<Fx>) =>
  h.div
    .class("fx-layer")
    .attr("aria-hidden", "true")
    .children(
      fx.map((effect) => {
        switch (effect._tag) {
          case "Fly": {
            const from = SPOTS[effect.from]
            const to = SPOTS[effect.to]
            return h.div
              .key(String(effect.id))
              .class("flyer", to.x < from.x && "leftward")
              .style({
                "--fx": u(from.x),
                "--fy": u(from.y),
                "--tx": u(to.x),
                "--ty": u(to.y),
                animationDelay: `${effect.delay}ms`
              })
              .children(h.div.class("sprite flyer-unit").style(sprite(warrior(effect.faction, "run"))))
          }
          case "Spawn": {
            const at = SPOTS[effect.region]
            return h.div
              .key(String(effect.id))
              .class("spawn", `faction-text-${FACTION_COLOR[effect.faction]}`)
              .style({ left: u(at.x), top: u(at.y) })
              .children(
                h.div.class("sprite spawn-dust").style(sprite("fx/dust-2", { once: true })),
                h.div.class("spawn-label").children(`+${effect.count}`)
              )
          }
          case "Summon": {
            const at = SPOTS[effect.region]
            return h.div
              .key(String(effect.id))
              .class("summoned")
              .style({ left: u(at.x), top: u(at.y) })
              .children(
                h.div.class("sprite summoned-unit").style(sprite(warrior(effect.faction, "run"))),
                h.div.class(`summoned-label faction-text-${FACTION_COLOR[effect.faction]}`).children("+1 to court")
              )
          }
          default:
            return null
        }
      })
    )

export const BoardView = (h: H, input: BoardInput) =>
  h.div.class("map-frame").children(
    h.div.class("map").children(
      h.div.class("water"),
      Terrain(h, input),
      France(h, input.board),
      REGIONS.map((region) => Island(h, input, region)),
      FxLayer(h, input.fx),
      Clouds(h)
    )
  )
