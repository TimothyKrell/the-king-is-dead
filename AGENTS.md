# The King is Dead: agent guide

A multiplayer board game on the RAT stack: Effect 4, XState 6, Alchemy on
Cloudflare, with `@effect/ui` (Effect UI) in place of Foldkit.

Before changing UI code, read `apps/web/node_modules/@effect/ui/AGENTS.md`.
Effect UI is in public preview and installed from a pinned pkg.pr.new
snapshot; that file matches the installed version. XState 6 docs are in
`node_modules/xstate/docs/` (start with `agents.md`).

## Layout

| Path                            | What it is                                                                   |
| ------------------------------- | ---------------------------------------------------------------------------- |
| `packages/game`                 | `@kid/game`: the rules engine, wire protocol and room machine. Pure, no I/O. |
| `packages/game/src/Engine.ts`   | Setup, legal options per card, `applyIntent`, power struggles, scoring.      |
| `packages/game/src/Protocol.ts` | Per-player views (hidden hands) and client/server message Schemas.           |
| `packages/game/src/Room.ts`     | XState machine for the room lifecycle (lobby, playing, finished).            |
| `packages/game/test`            | Rule tests and a fuzz test that plays hundreds of random games.              |
| `apps/web/src`                  | The Effect UI app. `room/Room.ts` is the game screen.                        |
| `apps/web/src/domain/Draft.ts`  | The card wizard: steps and eligible choices, derived from the engine.        |
| `apps/web/worker/index.ts`      | Cloudflare Worker and the `GameRoom` Durable Object (WebSocket hibernation). |
| `apps/infra/alchemy.run.ts`     | Alchemy stack that deploys the Worker, assets and Durable Object.            |
| `scripts/build-assets.py`       | Builds sprites from the Tiny Swords zip.                                     |

## Rules of the code

- The engine decides what is legal. The server applies every intent through
  `applyIntent`, and the UI builds choices only from the engine's option
  lists (`supportRegions`, `manoeuvreOptions`, ...). Never duplicate a rule
  in the UI or the Worker.
- `Draft.test.ts` drives the wizard through thousands of random positions
  and checks the engine accepts every intent it builds. Keep it passing when
  you change either side.
- Game state is plain JSON. The Durable Object persists the room record and
  rebuilds the XState snapshot with `resolveState`, so it can hibernate.
- Hidden information stays on the server: `viewFor` strips other players'
  hands and discard piles until the game ends.
- The Tiny Swords files must never be committed. They are generated into
  `apps/web/public/assets/ts`, which Git ignores.
- Use only erasable TypeScript syntax (`erasableSyntaxOnly`), so Node can run
  the engine and the bot directly.

## Commands

```sh
pnpm check                      # typecheck, test, oxlint, oxfmt --check
pnpm dev                        # local app + Worker + Durable Objects
pnpm bot <ROOM> [name] [ws-url] [delay-ms] [pass-chance]
pnpm assets <zip>               # rebuild sprites
pnpm run deploy                 # alchemy deploy
```

## Rule interpretations

The rulebook (second edition) is followed exactly. Where it is silent:

- **Undo protection.** A Manoeuvre (or Outmanoeuvre) may not swap back the
  exact followers that another player's Manoeuvre (or Outmanoeuvre) just
  swapped, while that card is still the most recent action. Passes and power
  struggles are not actions.
- **Players with no cards** pass automatically, since passing is their only
  option.
- **Second-faction tiebreak.** When second place among factions is itself
  tied with no struggle win to separate it, that tiebreak is skipped and the
  next one (who played all their cards first) applies.
- **Team tiebreak.** In a four-player coronation, "the team who first played
  all their action cards" is the team whose second member emptied their hand
  first.
- **Still tied** after every tiebreaker means a shared win.
- **Start player.** The host picks one, or the room chooses at random.
- The advanced game (cunning actions) is not implemented yet.
