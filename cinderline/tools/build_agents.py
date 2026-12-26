"""Generate the roster of rigged characters, their PBR atlases and motion clips.

Blender --background --factory-startup --python-exit-code 3 --python tools/build_agents.py -- client/public/models/agents [id ...]
For contact sheets run node --import tsx tools/agents/poses.ts .poses
then use tools/agents/review.py in Blender (see its module docstring).
"""
import sys
from pathlib import Path
import bpy

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent / 'agents'))
from wardrobe import LOOK, palette, body
from surface import Atlas, Mesh
from limbs import arms
from pack import Pack
from patterns import MEASURE
from motion import skeleton, animate
from magazines import magazines


def build(who, path, feeds):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    joints = skeleton(LOOK[who][-1])
    lift=MEASURE[who][6]*.001 if who in MEASURE else 0
    for bone,(start,end,parent) in joints.items():
        if bone.startswith(('foot','root')):continue
        start.z+=lift*(.48 if bone.startswith('shin') else 1)
        end.z+=lift*(0 if bone.startswith('shin') else .48 if bone.startswith('thigh') else 1)
    pack = Pack(joints)
    pack.doc["nodes"][pack.ids["hold"]]["extras"] = {"magazines": feeds}
    for name, generate, material, budget in [('body', body, 0, 11990), ('arms', arms, 1, 7990)]:
        atlas = Atlas(palette(who), name == 'arms', who)
        mesh = Mesh(atlas, name == 'arms')
        # Author garments on the common block, grade inseams with the rig.
        generate(mesh, skeleton(LOOK[who][-1]), who)
        for v in mesh.v:v.z+=lift*min(1,max(0,(v.z-.09)/.84))
        ob = mesh.blender(name, joints)
        pack.atlas(name, atlas)
        pack.mesh(ob, name, material, budget)
        if name == 'body':
            pack.mesh(ob, 'far', material, 3490)
    animate(pack, who)
    pack.write(path)
    size = path.stat().st_size
    assert size <= 1_200_000, (who, size)
    print('BUILT', who, size, flush=True)


args = sys.argv[sys.argv.index('--') + 1:]
out = Path(args[0])
out.mkdir(exist_ok=True, parents=True)
feeds = magazines()
for who in args[1:] or LOOK:
    build(who, out / (who + '.glb'), feeds)
