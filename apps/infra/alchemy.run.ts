import * as Cloudflare from "@alchemy.run/cloudflare"
import * as Alchemy from "alchemy"
import * as Effect from "effect/Effect"
import { fileURLToPath } from "node:url"

const web = fileURLToPath(new URL("../web", import.meta.url))

/**
 * One Worker serves the game: Vite builds the browser app into static assets,
 * and `worker/index.ts` routes each room's WebSocket to its own Durable Object.
 * Deployment state lives in `.alchemy/` next to this file.
 */
export default Alchemy.Stack(
  "KingIsDead",
  {
    providers: Cloudflare.providers(),
    state: Alchemy.localState()
  },
  Effect.gen(function* () {
    const game = yield* Cloudflare.Website.Vite("Game", {
      name: "the-king-is-dead",
      rootDir: web,
      main: "worker/index.ts",
      compatibility: { date: "2026-11-01" },
      env: {
        ROOMS: Cloudflare.DurableObject("GameRoom")
      },
      assets: {
        notFoundHandling: "single-page-application",
        runWorkerFirst: ["/api/*"]
      },
      memo: {
        include: ["**/*", "../../packages/game/src/**"],
        lockfile: true
      }
    })
    return { url: game.url }
  })
)
