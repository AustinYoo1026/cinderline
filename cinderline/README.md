# Cinderline

An original round-based tactical shooter for the browser: two crews of up to five, one charge, two sites. People only, no bots.
Its agents, weapon names and numbers, interface and sounds are its own. The map, Vanguard, comes from the owner's `fps` project. Model credits: `CREDITS.md`.

## Play

    npm install
    npm run dev:server     # game server, port 2567
    npm run dev:client     # http://localhost:5173

Open a private lobby and share its code, or use Find a match, which starts once both crews have picked. One person can start a private lobby alone to walk the map.
On a local network, run `npx vite client --host` and open `http://<this computer>:5173`. Browsers only allow mouse capture and sound there in ordinary windows, not embedded ones.

| Key | Action |
|---|---|
| WASD, Space, Ctrl, Shift | Move, jump, crouch, walk silently |
| Left / right mouse, R | Fire, aim, reload |
| 1 2 3, wheel | Primary, sidearm, pick |
| C Q E X | Abilities; press again to steer or set off a projectile; hold right mouse for the alternate throw |
| F | Set or defuse the charge; as Hush, also fetch a dropped charge from afar |
| B, Tab | Shop, scoreboard |

## Layout

- `shared/src`: `config.ts` holds every balance number; movement, guns, map collision, paths and packets run on both sides
- `server/src`: `match.ts` rules, `game.ts` simulation and rewind, `abilities.ts`, `room.ts` networking
- `client/src`: `play.ts` prediction and frame loop, `scene.ts` and `ability-view.ts` drawing, `main.tsx` interface, `audio.ts` synthesised sound

`npm test` runs the unit and network tests, `npm run test:e2e` two real Chrome windows, `npm run build` the type check and production build.
