# Quality checklist

State on 2026-12-25. "Tested" names an automated check; nothing here has been played by people yet, so no balance claims.

| Area | State | Evidence or gap |
|---|---|---|
| Movement | Tested | Speeds, stop time, jump, barriers, no lost ticks; ten routes within 4 % of times measured in Unreal |
| Gunplay | Tested | Fire rate at 64 and 128 ticks, spread, recoil, hit zones, penetration, armour. Wall material does not matter yet, only thickness |
| Match | Tested | Economy, plant, defuse, sides, overtime, short-handed play. Detonation does not hurt players yet |
| Abilities | Tested on the server | All 28 cast. Dashes, pulls and slows are not predicted, so they will feel delayed on a slow connection |
| Networking | Tested locally | Prediction, 200 ms rewind, ten clients in one room. Not tested under real latency or packet loss. All positions are sent to everyone, so a modified client could see through walls |
| Map | Collision complete | Drawn as plain coloured shapes. The 161 Blender models are copied but not placed |
| Characters | Basic | Seven shapes built in code with procedural motion. No rigs or authored clips |
| Weapons | Basic | 21 models. Equip and reload are simple movements; no inspect |
| Interface | Working | Menu, lobby, shop, HUD, scoreboard, spectating, settings |
| Audio | Basic | Synthesised and positional; no muffling through walls |
| Missing | | Practice range, dropped weapons, ult orbs, remote weapon pickup and switches for Telekinesis, loading by parts (5.4 MB script) |
