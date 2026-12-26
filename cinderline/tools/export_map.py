"""Export Vanguard's layout to JSON. Usage: python3 -B export_map.py <vanguard dir> <out.json>"""
import json, sys
sys.path.insert(0, sys.argv[1])
import layout as L
def rows(items): return [i._asdict() for i in items]
data = dict(
    extent=L.EXTENT, areas=rows(L.AREAS), props=[dict(p._asdict(), base=L.prop_base(p)) for p in L.PROPS],
    floors=[dict(name=a.name, rect=r, area=a.rect, z=a.z, roof=a.roof, callout=a.callout, floor=a.floor, stairs=a.stairs) for a, r in L.floors()],
    buildings=[dict(name=n, district=d, rect=r, top=t) for n, d, r, t in L.buildings()],
    callouts=L.CALLOUTS, landmarks=L.LANDMARKS, sites=rows(L.SITES), buy=L.BUY, barriers=L.BARRIERS,
    starts=L.STARTS, routes=L.ROUTES, plants=L.PLANTS, signs=L.SIGNS)
json.dump(data, open(sys.argv[2], "w"), separators=(",", ":"))
print({k: len(v) for k, v in data.items()})
