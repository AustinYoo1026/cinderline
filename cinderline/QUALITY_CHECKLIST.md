# Quality checklist

State on 2026-12-26. "Tested" names an automated check; nothing here has been played by people yet, so no balance claims.

| Area | State | Evidence or gap |
|---|---|---|
| Movement | Tested | Speeds, stop time, jump, barriers, no lost ticks; ten routes within 4 % of times measured in Unreal; air strafing, capped at 1.12 times running speed; hits and hard landings slow for half a second, falls of more than about 5 m hurt |
| Gunplay | Tested | Fire rate at 64 and 128 ticks, spread, recoil, hit zones, penetration, armour, bursts, second shots, reloads, knife. Penetration depends on material and thickness; being slowed never makes shots straighter |
| Match | Tested | Economy, plant, defuse, sides, overtime, short-handed play. Detonation hurts everyone near it |
| Abilities | Tested on the server | All 120 cast and clean up with the round; the first five and the shared behaviours have tests of what they do. The twenty-five newer agents have starting numbers nobody has played with. All thirty have their own body (under 12,000 triangles, a lighter one from 18 m) and effects. Dash, updraft and slide start at once on the client; other moves wait one round trip, so they feel delayed on a slow connection |
| Networking | Tested locally | Prediction, 200 ms rewind, ten clients in one room, two clients agreeing on abilities. Ten players casting: 60 fps on the development Mac, about 29 KB/s to each player. Not tested under real latency or packet loss. Enemies out of sight are not sent, only their steps; abilities and shots still are, and smoke does not count as cover for this. A dropped or reloaded player gets their place back for 30 s |
| Map | Dressed | Models, signs and textures of the `fps` project over the tested collision; one crate design. The loose files in `client/public/models/map` are no longer used |
| Characters | Working | All five have skeletons, clips and first-person arms. Textured bodies of about 20,000 triangles with a 6,000-triangle version past 18 m, closed first-person arms, hands placed per gun. Stylised rather than photographic; faces are simple. Built by Codex (Astra), checked in the game |
| Weapons | Basic | 21 models, sized to about the same share of the screen at any field of view. Equip, reload with a moving magazine, inspect, muzzle flash at the barrel, cases and marks by surface. Guns without a separate magazine reload with a loose cartridge |
| Interface | Working | Menu, agent selection with 3D figure, lock and countdown, shop, HUD, scoreboard, spectating, settings with rebindable keys |
| Audio | Basic | Synthesised and positional; dulled by walls and distance, light echo, steps and impacts by material. There is no music or voice chat, so no volume for them. Not judged by ear |
| Missing | | Practice range, dropped weapons, ult orbs, remote weapon pickup and switches for Telekinesis, LOD for the map, compressed textures (KTX2), web workers |
