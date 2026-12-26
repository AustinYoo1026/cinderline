"""Copy gun models from the fps project under Cinderline's names. Usage: python3 -B import_weapons.py <SourceArt/Weapons> <out dir> <points.json>"""
import json, pathlib, shutil, sys
NAMES = dict(Classic="pip", Shorty="stub", Frenzy="chatter", Ghost="murmur", Bandit="latch", Sheriff="magnate", Stinger="wasp", Spectre="thrum",
    Bucky="gravel", Judge="rockfall", Bulldog="cadence", Guardian="plumb", Phantom="loom", Vandal="tern", Warden="sextant",
    Marshal="sparrow", Outlaw="twinpeak", Operator="meridian", Ares="kiln", Odin="bellows", Knife="pick")
if __name__ == "__main__":
    src, out = map(pathlib.Path, sys.argv[1:3]); out.mkdir(parents=True, exist_ok=True)
    points = json.loads((src / "points.json").read_text())
    for old, new in NAMES.items(): shutil.copyfile(src / f"SM_{old}.glb", out / f"{new}.glb")
    pathlib.Path(sys.argv[3]).write_text(json.dumps({new: points[old] for old, new in NAMES.items()}, indent=1))
    print(len(NAMES), "weapons")
