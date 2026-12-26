# Cinderline

An original round-based tactical shooter for the browser: two crews of up to five, one charge, two sites. People only, no bots.
Its agents, interface and sounds are its own. The map, Vanguard, and the guns with their names and numbers come from the owner's `fps` project. Model credits: `CREDITS.md`.

## Play

    npm install
    npm run dev:server     # game server, port 2567
    npm run dev:client     # http://localhost:5173

Open a private lobby and share its code, or use Find a match, which gives both crews 45 seconds to choose and starts early once everybody has locked in. One person can start a private lobby alone to walk the map.
On a local network, run `npx vite client --host` and open `http://<this computer>:5173`. Browsers only allow mouse capture and sound there in ordinary windows, not embedded ones.

| Key | Action |
|---|---|
| WASD, Space, Ctrl, Shift | Move, jump, crouch, walk silently |
| Left / right mouse, R | Fire, aim or second shot, reload |
| 1 2 3, wheel | Primary, sidearm, knife |
| C Q E X | Abilities; press again to steer or set off a projectile; hold right mouse for the alternate throw |
| F | Set or defuse the charge; as Cairn, also fetch a dropped charge from afar |
| Space held | As Kestrel, glide |
| B, Tab | Shop, scoreboard |
| P | Dev mode, for the host of a private lobby: endless credits and abilities, switch sides, end, restart or skip parts of a round |

## Layout

- `shared/src`: `config.ts` holds every balance number except the guns, which are in `arsenal.json`; movement, guns, map collision, paths and packets run on both sides
- `server/src`: `match.ts` rules, `game.ts` simulation and rewind, `room.ts` networking, abilities as below
- `client/src`: `play.ts` prediction and frame loop, `scene.ts` and `ability-view.ts` drawing, `main.tsx` interface, `audio.ts` synthesised sound

### Agents

The roster is Cairn, Dynamo, Kestrel, Wick and Hollow:

- `shared/src/agents.ts`: every number, text, key, cost and cancel rule of the first five, and the status effects with their stacking rules. `crew.ts`: the same for the other twenty-five. Balance them here
- `server/src/kits.ts` and `kits/<agent>.ts`: casting, charges, projectiles, meters and one handler per ability. `kits/common.ts`: about twenty behaviours (thrown things, zones, traps, seekers, walls…) that the twenty-five share; what each does to people is set by `tune` in `crew.ts`, and most new abilities need no code. `effects.ts` keeps the status effects
- `shared/src/quick.ts`: dash, updraft and slide, run by client and server on the same input so they start at once
- `client/src/fx/`: smoke, particles, thrown objects and shock rings; `kit-view.ts`: the effects of the first five; `crew-view.ts` with `fx/duelists.ts`, `controllers.ts`, `scouts.ts` and `wardens.ts`: the effects of the other twenty-five, by ability name; `agent-model.ts`: rigged bodies, first-person arms, animation layers; `preview.tsx`: the selection screen's figure and portraits
- `client/src/town.ts`: walls and floors drawn from the same data as the collision, dressed with packed models; `crates.ts`: the one crate design, cut to each stack's size; `charge.ts`: the charge
- `client/src/settings.tsx`: the settings screen; `binds.ts`: actions and their keys. Settings live in the browser's local storage
- `tools/pack_town.py` packs the town's models, placements and textures from the `fps` project, which it only reads: `python3 -B tools/pack_town.py <fps> .`
- `tools/build_agents.py` with `tools/agents/` builds the thirty models, first-person arms, textures, rigs and clips. After editing: `/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python-exit-code 3 --python tools/build_agents.py -- client/public/models/agents`

`server/src/abilities.ts` holds what they share: sight lines, returning charges and Cairn's fetch. Most abilities are taken in hand by their key (`inHand` in `agents.ts`): fire uses them, aim uses them the other way (`altOf`), the key puts them away. Creatures without `free` in their `tune` are seen through while their owner stands still. F sets off a placed trap or picks up a device close by. All flashes go through `Kits.flash`.
There are thirty agents: nine duelists, seven controllers, seven scouts and seven wardens.
`shared/src/agents.ts` also holds the status effects (`EFFECTS`) and what a concussion does (`CONCUSS`). `raiseWall` in `world.ts` puts up walls that stop everything, only people, or only bullets, on the server and on every client.
`shared/src/surface.ts` decides which things on the map are wood, metal or stone: penetration, impact marks and steps follow from it. `MOVE` in `config.ts` has the numbers for being slowed by hits and for hard landings.
`server/src/sight.ts` decides which enemies a client is told about; `NET.sight` sets its allowances. Steps of enemies a client is not told about are sent as sounds.
The held gun is drawn through a lens of its own (`VIEW` and `VIEW_LENS` in `play.ts`), so the field of view does not change its size.

`MATCH.select` in `config.ts` sets the countdown and whether a crew may field the same agent twice.

Do not edit `arsenal.json` by hand. To take over changes from `fps`: `python3 -B tools/import_arsenal.py <fps>/Tools shared/src/arsenal.json`.
Guns keep Cinderline's old ids in code and file names, such as `tern` for the Vandal; `tools/import_weapons.py` lists the pairs.

`npm test` runs the unit and network tests, `npm run test:e2e` two real Chrome windows, `npm run build` the type check and production build.
