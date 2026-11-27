# The King is Dead, online

A real-time, phone-friendly table for Peer Sylvester's _The King is Dead_
(second edition, Osprey Games), drawn with Pixel Frog's _Tiny Swords_ art.
Two to four friends share a room code, then scheme over medieval Britain
from their own phones.

It runs on Cloudflare: one Worker serves the app, and each room is a Durable
Object that holds the game and pushes every move to every player over a
WebSocket. Rooms survive refreshes and dropped connections, and players
rejoin their own seat.

## Play

1. Open the site, pick a name and portrait, and choose **Create a room**.
2. Share the link (tap the room code). Friends open it, or enter the code.
3. The host starts the game once two to four players are seated. With
   four, seats 1 and 3 play against seats 2 and 4.

On your turn, tap a card. The board highlights where it can go and walks you
through each choice, previews the result, then asks which follower to
summon to your court. Or pass. **Rules** in the top bar has the full
reference, **Log** has every move, and **Courts** shows everyone's
followers.

## Develop

Requirements: Node 24 or newer, pnpm, Python 3 with Pillow (for the art).

```sh
pnpm install
pnpm assets "/path/to/Tiny Swords (Free Pack).zip"   # once; see Art below
pnpm dev                                              # http://localhost:5173
```

`vite dev` runs the Worker and its Durable Objects locally in workerd, so
multiplayer works across browser tabs and devices on your network.

Bots that play random legal moves are handy for testing:

```sh
pnpm bot ABCDE "Lady Anne"     # room code, name
pnpm bot ABCDE "Duke Rob" ws://localhost:5173 900 0.6
```

Checks:

```sh
pnpm check   # typecheck, tests, lint and formatting
```

## Deploy

Deploys use [Alchemy](https://alchemy.run) (`apps/infra/alchemy.run.ts`).
`apps/infra/.env` names the Alchemy profile (Cloudflare account) and stage;
it currently deploys to the `course-vault` profile, stage `prod`, at
<https://the-king-is-dead.tk-d86.workers.dev>.

```sh
pnpm run deploy
```

To use another account, connect it to a profile and change `.env`:

```sh
pnpm --filter @kid/infra exec alchemy profile edit --profile default --add Cloudflare
```

The stack builds the web app with Vite and deploys one Worker with a
`GameRoom` Durable Object namespace. Alchemy keeps deployment state in
`apps/infra/.alchemy/`; deploy from the same checkout, or `pnpm run destroy` to
remove everything.

## Art

The _Tiny Swords_ free pack may be used in games, but its files may not be
redistributed, so they are not in this repository. Download the free pack
from <https://pixelfrog-assets.itch.io/tiny-swords> and run `pnpm assets`
with the path to the zip. The script writes trimmed sprites to
`apps/web/public/assets/ts` (ignored by Git) and their sizes to
`apps/web/src/generated/sprites.ts`.

## Credits

_The King is Dead_ is designed by Peer Sylvester and published by Osprey
Games. This is an unofficial fan project for playing with friends. Art from
_Tiny Swords_ by Pixel Frog.
