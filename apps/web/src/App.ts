import { Command, Head, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Effect, Schema } from "effect"
import { Home } from "./Home.ts"
import { Room } from "./room/Room.ts"

export const AppProps = Schema.Struct({
  code: Schema.NullOr(Schema.String),
  name: Schema.String,
  avatar: Schema.Number
})

const AppMessage = UiSchema.TaggedEnum({
  EnteredHome: { code: Schema.String, name: Schema.String, avatar: Schema.Number },
  LeftRoom: {}
})

const Remember = Command.make(
  "Remember",
  { args: { name: Schema.String, avatar: Schema.Number, path: Schema.String } },
  ({ name, avatar, path }) =>
    Effect.sync(() => {
      localStorage.setItem("kid:name", name)
      localStorage.setItem("kid:avatar", String(avatar))
      if (location.pathname !== path) history.pushState(null, "", path)
    })
)

export const App = Html.component({
  name: "App",
  props: AppProps,
  model: Schema.Struct({
    room: Schema.NullOr(Schema.String),
    name: Schema.String,
    avatar: Schema.Number,
    /** Only offer the last code on the home screen once. */
    lastCode: Schema.String
  }),
  message: AppMessage
}).make({
  init: ($) => ({
    // A shared link opens the room straight away once the player has a name.
    room: $.props.code !== null && $.props.name !== "" ? $.props.code : null,
    name: $.props.name,
    avatar: $.props.avatar,
    lastCode: $.props.code ?? ""
  }),
  update: {
    EnteredHome: ($, { code, name, avatar }) =>
      $.evolve({ room: code, name, avatar, lastCode: code }).run(
        Remember.make({ name, avatar, path: `/r/${code}` }).pipe(Command.asNoop)
      ),
    LeftRoom: ($) =>
      $.evolve({ room: null }).run(
        Remember.make({ name: $.model.name, avatar: $.model.avatar, path: "/" }).pipe(Command.asNoop)
      )
  },
  head: ({ model }) => [Head.title(model.room === null ? "The King is Dead" : `Room ${model.room} · The King is Dead`)],
  view: (h, model) =>
    model.room === null
      ? Home(h, {
          key: "home",
          props: { initialName: model.name, initialAvatar: model.avatar, initialCode: model.lastCode },
          onEmit: { Entered: ({ code, name, avatar }) => AppMessage.EnteredHome({ code, name, avatar }) }
        })
      : Room(h, {
          key: model.room,
          props: { code: model.room, name: model.name, avatar: model.avatar },
          onEmit: { Left: () => AppMessage.LeftRoom() }
        })
})
