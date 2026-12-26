"""Pack Vanguard's dressing for the browser. Usage: python3 -B tools/pack_town.py <fps project> <cinderline>
Reads the piece list, materials, models and CC0 textures of the fps project and changes nothing there.
Writes client/src/town-materials.json, client/public/models/town.{json,bin} and client/public/textures/."""
import json, os, struct, subprocess, sys
FPS, OUT = map(os.path.abspath, sys.argv[1:3])
sys.path.insert(0, FPS + "/Tools/vanguard")
import art, dress as D, layout as L
ART, SKIP = FPS + "/SourceArt/Vanguard/", {"Sky"}
SIZES = {5123: ("H", 2), 5125: ("I", 4), 5126: ("f", 4)}

def glb(name):
    raw = open(f"{ART}SM_V_{name}.glb", "rb").read()
    n = struct.unpack("<I", raw[12:16])[0]
    j, body = json.loads(raw[20:20 + n]), raw[28 + n:]
    assert len(j["meshes"]) == 1 and not any(k in j["nodes"][0] for k in ("translation", "rotation", "scale", "matrix")), name
    def read(i):
        a, v = j["accessors"][i], j["bufferViews"][j["accessors"][i]["bufferView"]]
        assert "byteStride" not in v, name
        code, size = SIZES[a["componentType"]]
        count = a["count"] * dict(SCALAR=1, VEC2=2, VEC3=3)[a["type"]]
        at = v.get("byteOffset", 0) + a.get("byteOffset", 0)
        return struct.unpack(f"<{count}{code}", body[at:at + count * size])
    return [(j["materials"][p["material"]]["name"], read(p["attributes"]["POSITION"]), read(p["attributes"]["NORMAL"]), read(p["attributes"]["TEXCOORD_0"]), read(p["indices"])) for p in j["meshes"][0]["primitives"]]

data, meshes, slots = bytearray(), {}, {}
def put(raw):
    at = len(data); data.extend(raw); data.extend(b"\0" * (-len(data) % 4)); return at
batches = {}
for p in D.dress():
    if p.mesh in SKIP: continue
    if p.mesh not in meshes:
        parts = glb(p.mesh); slots[p.mesh] = [s for s, *_ in parts]; meshes[p.mesh] = []
        for slot, pos, nor, uv, idx in parts:
            n = len(pos) // 3
            meshes[p.mesh].append([n, len(idx), put(struct.pack(f"<{n*3}f", *pos)), put(struct.pack(f"<{n*3}b", *(max(-127, min(127, round(v * 127))) for v in nor))), put(struct.pack(f"<{n*2}f", *uv)), put(struct.pack(f"<{len(idx)}I", *idx))])
    made = tuple(art.material(s, p.zone, p.swap) for s in slots[p.mesh])
    batches.setdefault((p.mesh, made, bool(p.shadow)), []).append([round(float(v), 4) for v in (*p.pos, p.yaw, *p.scale)])
means = json.load(open(ART + "Textures/means.json"))
used = {s for _, made, _ in batches for s in made}
solid = dict(
    floors=[art.paving(a) for a, _ in L.floors()],
    roofs=[D.paint(L.district((r[0] + r[2]) / 2, (r[1] + r[3]) / 2), (r[0] + r[2]) / 2, (r[1] + r[3]) / 2) for _, r in L.floors()],
    roofTops=[None if a.roof is None else round(max(a.roof + .8, L.building_top((r[0] + r[2]) / 2, (r[1] + r[3]) / 2)), 3) for a, r in L.floors()],
    buildings=[D.paint(d, (r[0] + r[2]) / 2, (r[1] + r[3]) / 2) for _, d, r, _ in L.buildings()])
used |= {*solid["floors"], *solid["roofs"], *solid["buildings"], "SignDark", "Wood", "WoodDark", "Steel", "Trim", "Container", "ZoneA", "ZoneB", "Panel"}
surface = {}
for k in sorted(used & set(art.S)):
    tex, tint, tile, rough, metal, bump, joint, dark = art.S[k]
    tex = {"Setts": "PavingStones128", "SettsTurned": "PavingStones128"}.get(k, tex) or "Grass004"
    if k.startswith("Setts"): tile, joint = 1.6, (0, 0)
    if k == "Hedge": tile, tint = .5, (.06, .11, .05)
    surface[k] = dict(tex=tex, tint=tint, mean=means[tex], tile=tile, rough=rough, metal=metal, bump=bump * .45, joint=[*joint, art.WEAR.get(k, 0)], dark=dark, detail=.25 if k in art.SMOOTH else .8)
rest = {k: v for k, v in dict(ink=art.INK, glow=art.GLOW, room=art.ROOM).items()}
known = set(surface) | set(art.INK) | set(art.GLOW) | set(art.ROOM) | {"Mountain", "Clouds"}
assert used <= known, used - known
json.dump(dict(surface=surface, **rest, solid=solid, texts=[[*t[:6]] for t in D.TEXTS]), open(OUT + "/client/src/town-materials.json", "w"), separators=(",", ":"))
os.makedirs(OUT + "/client/public/textures", exist_ok=True)
json.dump(dict(meshes=meshes, batches=[[m, made, s, sum(p, [])] for (m, made, s), p in batches.items()]), open(OUT + "/client/public/models/town.json", "w"), separators=(",", ":"))
open(OUT + "/client/public/models/town.bin", "wb").write(data)
for tex in sorted({v["tex"] for v in surface.values()}):
    for kind in ("Color", "NormalDX"):
        subprocess.run(["sips", "-Z", "1024", "-s", "formatOptions", "78", f"{ART}Textures/{tex}_{kind}.jpg", "--out", f"{OUT}/client/public/textures/{tex}_{kind}.jpg"], check=True, stdout=subprocess.DEVNULL)
print(len(data), len(meshes), len(batches), len(surface))
