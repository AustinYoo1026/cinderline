"""Copy every gun's numbers from the fps project. Never retype them. Usage: python3 -B import_arsenal.py <fps/Tools> <out.json>
Units become metres, seconds, degrees and shots per second. Looks and sounds are left out."""
import json, sys
sys.path[:0] = [sys.argv[1]]
import arsenal
from import_weapons import NAMES

def trigger(t):
    out = dict(mode=t["fire_mode"].lower(), rate=round(t["rounds_per_minute"] / 60, 5), pellets=t.get("pellets_per_shot", 1), ammo=t.get("ammo_per_shot", 1))
    if out["mode"] == "burst": out.update(burst=t["burst_count"], burstRate=round(t["burst_rounds_per_minute"] / 60, 5))
    if t.get("ramp_rounds_per_minute"): out.update(rampRate=round(t["ramp_rounds_per_minute"] / 60, 5), rampShots=t["ramp_shots"])
    return out
def bands(d): return [dict(to=b["to_meters"], head=b["head"], body=b["body"], leg=b["leg"]) for b in d["bands"]]
def accuracy(a):
    # Absent and negative values mean the same defaults as in TacWeaponDefinition.h.
    crouch = a.get("crouch_multiplier", 0.8); aimed = a.get("aimed_crouch_multiplier", -1)
    return dict(hip=a["hip"], aimed=a["aimed"], crouch=crouch, aimedCrouch=aimed if aimed >= 0 else crouch, crouchWalk=a.get("crouch_walk", 0), walk=a.get("walk", 0), run=a["run"], air=a["air"],
        free=a.get("free_speed_fraction", 0.3), perShot=a["spray_per_shot"], sprayMax=a["spray_max"], aimedSprayMax=a.get("aimed_spray_max", 0) or a["spray_max"])
def gun(name):
    w = arsenal.WEAPONS[f"DA_{name}"]; d, r = w["damage"], w["recoil"]
    out = dict(id=NAMES[name], name=name, **{"class": dict(MACHINE_GUN="heavy").get(w["category"], w["category"].lower())}, cost=w["price"], killReward=arsenal.REFERENCE["economy"]["kill_reward"],
        trigger=trigger(w), damage=bands(d), armourPass=d["armor_penetration"], penetration=d["penetration_power"] / 100, range=d["max_range_meters"], accuracy=accuracy(w["accuracy"]),
        recoil=dict(pattern=r["pattern"], loop=r["loop_yaw_amplitude"], runPitch=r.get("run_pitch_multiplier", 1), delay=r.get("recovery_delay", 0.12), rate=r.get("recovery_rate", 22), view=r["view_fraction"]),
        mag=w["magazine_size"], reserve=w["reserve_ammo"], equip=w["equip_time"], reload=w.get("reload_time", 0), credit=w.get("reload_credit_time", 0), runSpeed=w["run_speed"] / 100, quiet=w.get("suppressed", False), kick=w["view_model"]["kick_translation"][0])
    if w.get("reload_by_round"): out["byRound"] = dict(start=w.get("reload_start_time", 0), each=w["round_reload_time"])
    if w["can_aim"]: out["aim"] = dict(time=w["aim_time"], speed=w["aim_speed_multiplier"], zoom=[w["aim_zoom"], *w.get("extra_zooms", [])])
    if w.get("has_aimed_trigger"): out["aimedTrigger"] = trigger(w["aimed_trigger"])
    if w.get("has_alt_shot"):
        a = w["alt_shot"]; out["alt"] = dict(trigger=trigger(a["trigger"]), accuracy=accuracy(a["accuracy"]), kick=a["kick_multiplier"] if "kick_multiplier" in a else 1)
        if a.get("own_damage"): out["alt"].update(damage=bands(a["damage"]), range=a["damage"]["max_range_meters"])
        if a.get("burst_distance_meters"): out["alt"]["burstAt"] = a["burst_distance_meters"]
    if "melee" in w: m = w["melee"]; out["melee"] = dict(radius=m["sweep_radius"] / 100, back=m["back_multiplier"], backArc=m["back_arc"])
    return out

if __name__ == "__main__":
    guns = [gun(n) for n in [*arsenal.ORDER, "Knife"]]
    with open(sys.argv[2], "w") as f:
        f.write("[\n" + ",\n".join("{\n" + ",\n".join(f" {json.dumps(k)}: {json.dumps(v)}" for k, v in g.items()) + "\n}" for g in guns) + "\n]\n")
    print(len(guns), "guns")
