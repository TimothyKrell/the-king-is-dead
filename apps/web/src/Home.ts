import { Command, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Effect, Random, Schema } from "effect"
import { nine, sprite, three } from "./domain/Sprites.ts"

const AVATARS = 25
// No I or O, so codes read cleanly aloud.
const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ"

export const normalizeCode = (code: string): string =>
  code
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, 6)

const HomeMessage = UiSchema.TaggedEnum({
  UpdatedName: { value: Schema.String },
  UpdatedCode: { value: Schema.String },
  ClickedAvatar: { avatar: Schema.Number },
  ClickedCreate: {},
  SubmittedJoin: {},
  CompletedRollRoomCode: { code: Schema.String }
})

export const HomeEvents = UiSchema.TaggedEnum({
  Entered: { code: Schema.String, name: Schema.String, avatar: Schema.Number }
})

export const rollRoomCode = Effect.gen(function* () {
  let code = ""
  for (let i = 0; i < 5; i++) {
    code += CODE_LETTERS.charAt(Math.floor((yield* Random.next) * CODE_LETTERS.length))
  }
  return code
})

const RollRoomCode = Command.make("RollRoomCode", {}, () =>
  rollRoomCode.pipe(Effect.map((code) => HomeMessage.CompletedRollRoomCode({ code })))
)

export const Home = Html.component({
  name: "Home",
  props: Schema.Struct({ initialName: Schema.String, initialAvatar: Schema.Number, initialCode: Schema.String }),
  model: Schema.Struct({
    name: Schema.String,
    avatar: Schema.Number,
    code: Schema.String,
    error: Schema.NullOr(Schema.String)
  }),
  message: HomeMessage,
  events: HomeEvents
}).make({
  init: ($) => ({ name: $.props.initialName, avatar: $.props.initialAvatar, code: $.props.initialCode, error: null }),
  update: {
    UpdatedName: ($, { value }) => $.evolve({ name: value.slice(0, 18), error: null }),
    UpdatedCode: ($, { value }) => $.evolve({ code: normalizeCode(value), error: null }),
    ClickedAvatar: ($, { avatar }) => $.evolve({ avatar }),
    ClickedCreate: ($) =>
      $.model.name.trim() === "" ? $.evolve({ error: "Choose a name first." }) : $.run(RollRoomCode.make()),
    SubmittedJoin: ($) =>
      $.model.name.trim() === ""
        ? $.evolve({ error: "Choose a name first." })
        : $.model.code.length < 4
          ? $.evolve({ error: "Room codes are 4 to 6 letters." })
          : $.emit(HomeEvents.Entered({ code: $.model.code, name: $.model.name.trim(), avatar: $.model.avatar })),
    CompletedRollRoomCode: ($, { code }) =>
      $.emit(HomeEvents.Entered({ code, name: $.model.name.trim(), avatar: $.model.avatar }))
  },
  view: (h, model) =>
    h.main.class("home").children(
      h.section.class("hero").children(
        h.div
          .class("hero-scene")
          .attr("aria-hidden", "true")
          .children(
            h.div.class("hero-castle").style(sprite("buildings/castle-blue")),
            h.div.class("hero-castle").style(sprite("buildings/castle-red")),
            h.div.class("hero-castle").style(sprite("buildings/castle-yellow")),
            h.div.class("sprite hero-unit").style(sprite("units/warrior-idle-blue")),
            h.div.class("sprite hero-unit").style(sprite("units/warrior-idle-red", { delay: "-300ms" })),
            h.div.class("sprite hero-unit").style(sprite("units/warrior-idle-yellow", { delay: "-600ms" }))
          ),
        h.h1.class("title").children(h.span.class("title-crown").children("♛"), "The King is Dead"),
        h.p
          .class("tagline")
          .children(
            "Three factions. Eight regions. One empty throne. Scheme with friends to crown yourself ruler of Britain."
          )
      ),
      h.section
        .class("home-card")
        .style(nine("ui/banner", 0.42))
        .children(
          h.div.class("home-ribbon").style(three("ui/ribbon-blue", 52)).children("Claim your seat"),
          h.label.class("field").children(
            h.span.children("Your name"),
            h.input
              .attrs({ maxlength: "18", autocomplete: "nickname", placeholder: "Lady Macbeth", enterkeyhint: "done" })
              .value(model.name)
              .on("input", ({ value }) => HomeMessage.UpdatedName({ value }))
          ),
          h.div.class("field").children(
            h.span.children("Your portrait"),
            h.div
              .class("avatar-grid")
              .attr("role", "radiogroup")
              .children(
                Array.from({ length: AVATARS }, (_, avatar) =>
                  h.button
                    .key(String(avatar))
                    .class("avatar-choice", model.avatar === avatar && "chosen")
                    .attrs({
                      type: "button",
                      role: "radio",
                      "aria-checked": String(model.avatar === avatar),
                      "aria-label": `Portrait ${avatar + 1}`
                    })
                    .style({ backgroundImage: `url("/assets/ts/avatars/${avatar + 1}.png")` })
                    .on("click", HomeMessage.ClickedAvatar({ avatar }))
                )
              )
          ),
          model.error !== null && h.p.class("form-error").attr("role", "alert").children(model.error),
          h.button
            .class("btn btn-gold big")
            .attrs({ type: "button" })
            .on("click", HomeMessage.ClickedCreate())
            .children("Create a room"),
          h.div.class("or").children(h.span.children("or join friends")),
          h.form
            .class("join")
            .on("submit", HomeMessage.SubmittedJoin())
            .children(
              h.input
                .class("code-input")
                .attrs({
                  placeholder: "CODE",
                  "aria-label": "Room code",
                  autocapitalize: "characters",
                  autocomplete: "off",
                  maxlength: "6",
                  enterkeyhint: "go"
                })
                .value(model.code)
                .on("input", ({ value }) => HomeMessage.UpdatedCode({ value })),
              h.button.class("btn btn-blue").attrs({ type: "submit" }).children("Join")
            )
        ),
      h.footer
        .class("credits")
        .children(
          "A fan-made table for The King is Dead by Peer Sylvester (Osprey Games). Art: Tiny Swords by Pixel Frog."
        )
    )
})
