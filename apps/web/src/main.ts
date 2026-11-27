import { BrowserHost } from "@effect/ui/html"
import { Effect, Layer } from "effect"
import { App } from "./App.ts"
import { allSources } from "./domain/Sprites.ts"
import { normalizeCode } from "./Home.ts"

const roomInPath = /^\/r\/([A-Za-z]{4,6})\/?$/.exec(location.pathname)?.[1]
const savedAvatar = Number(localStorage.getItem("kid:avatar") ?? Number.NaN)

const props = {
  code: roomInPath === undefined ? null : normalizeCode(roomInPath),
  name: localStorage.getItem("kid:name") ?? "",
  avatar: Number.isInteger(savedAvatar) ? savedAvatar : Math.floor(Math.random() * 25)
}

// Warm the image cache so animations don't flicker the first time they play.
for (const src of allSources()) {
  const image = new Image()
  image.decoding = "async"
  image.src = src
}

const Main = BrowserHost.mount(App, props, document.getElementById("root")!)

Layer.launch(Main).pipe(Effect.runFork)
