"""Indexed GLB writer. Keep shared skeletons, normalized joint weights and UVs,
and one copy of the three-channel occlusion/roughness/metal texture."""
import bpy
import numpy as np
import json, struct, subprocess
from pathlib import Path

def game(p):
    return (p.x,p.z,-p.y)

def orient_shells(me):
    """A thin, curled hem can reverse when simplified down to a tetrahedron.
    Check every closed island before splitting vertices at seams and hard edges.
    """
    import bmesh
    bm=bmesh.new()
    bm.from_mesh(me)
    assert all(e.is_contiguous for e in bm.edges), 'Open seam or inconsistent winding'
    changed=False
    for seed in bm.faces:
        if seed.tag:continue
        seed.tag=True
        island=[seed]
        origin=seed.verts[0].co.copy()
        volume=0.
        for face in island:
            a,b,c=[v.co-origin for v in face.verts]
            volume+=a.dot(b.cross(c))
            for edge in face.edges:
                for adjacent in edge.link_faces:
                    if not adjacent.tag:
                        adjacent.tag=True
                        island.append(adjacent)
        if volume<0:
            bmesh.ops.reverse_faces(bm,faces=island)
            changed=True
    if changed:
        bm.normal_update()
        bm.to_mesh(me)
        me.update()
        me.calc_loop_triangles()
    bm.free()

class Pack:
    def __init__(self,j):
        self.j=j
        self.data=bytearray()
        self.arrays={}
        self.doc=dict(asset=dict(version='2.0',generator='Cinderline / Blender'),scene=0,scenes=[dict(nodes=[0])],
                      nodes=[],materials=[],meshes=[],images=[],textures=[],skins=[],animations=[],accessors=[],bufferViews=[])
        ids=self.ids={b:i for i,b in enumerate(j)}
        inv=[]
        for b,(p,end,parent) in j.items():
            node=dict(name=b,translation=game(p-j[parent][0] if parent else p))
            children=[ids[c] for c in j if j[c][2]==b]
            if children:node['children']=children
            self.doc['nodes'].append(node)
            mat=np.eye(4)
            mat[3,:3]=game(-p)
            inv.append(mat.ravel())
        self.doc['skins'].append(dict(joints=list(ids.values()),skeleton=0,inverseBindMatrices=self.array(inv)))
    def block(self,blob):
        views=self.doc['bufferViews']
        views.append(dict(buffer=0,byteLength=len(blob),byteOffset=len(self.data)))
        self.data.extend(blob)
        self.data.extend(bytes(-len(self.data)%4))
        return len(views)-1
    def array(self,arr,typ='f',normalized=False,limits=False):
        a=np.ascontiguousarray(arr,dtype=typ)
        key=(typ,a.shape,normalized,limits,a.tobytes())
        if key in self.arrays:return self.arrays[key]
        self.arrays[key]=len(self.doc["accessors"])
        spec=dict(bufferView=self.block(a.tobytes()),componentType={'f':5126,'B':5121,'H':5123}[typ],
                  count=len(a),type={1:'SCALAR',2:'VEC2',3:'VEC3',4:'VEC4',16:'MAT4'}[a.size//len(a)])
        if normalized:spec.update(normalized=True)
        if limits:spec.update(min=a.min(axis=0).reshape(-1).tolist(),max=a.max(axis=0).reshape(-1).tolist())
        self.doc['accessors'].append(spec)
        return len(self.doc['accessors'])-1
    def atlas(self,name,atlas):
        maps=[]
        for webp in atlas.webp():
            i=len(self.doc['images'])
            self.doc['images'].append(dict(bufferView=self.block(webp),mimeType='image/webp'))
            self.doc['textures'].append(dict(source=i))
            maps.append(dict(index=i))
        self.doc['materials'].append(dict(name=name,pbrMetallicRoughness=dict(baseColorTexture=maps[0],metallicRoughnessTexture=maps[2]),
                normalTexture=maps[1],occlusionTexture=maps[2],emissiveTexture=maps[3],emissiveFactor=[1,1,1]))
    def mesh(self,ob,name,mat,target):
        bpy.context.view_layer.objects.active=ob
        me=ob.data
        me.calc_loop_triangles()
        if len(me.loop_triangles)>target:
            mod=ob.modifiers.new('reduce','DECIMATE')
            if name=='body':
                # Keep the tiny eyelids and iris islands through the first reduction.
                group=ob.vertex_groups.new(name='reduce')
                group.add([v.index for v in me.vertices if not (
                    1.566<v.co.z<1.744 and v.co.y>.069 and abs(v.co.x)<.058)],1,'REPLACE')
                mod.vertex_group=group.name
                mod.vertex_group_factor=1
            mod.ratio=(target-10)/len(me.loop_triangles)
            mod.use_collapse_triangulate=True
            bpy.ops.object.modifier_apply(modifier=mod.name)
            if name=='body':ob.vertex_groups.remove(ob.vertex_groups['reduce'])
            me.calc_loop_triangles()
        orient_shells(me)
        n=len(me.loop_triangles)
        print(name,n,flush=True)
        assert n<=target+10
        def grab(src,attr,size,dtype='f'):
            out=np.empty(len(src)*size,dtype)
            src.foreach_get(attr,out)
            return out.reshape(-1,size)
        # Split vertices only at normal and UV discontinuities.
        idx=grab(me.loops,'vertex_index',1,'i')
        uv=grab(me.uv_layers.active.data,'uv',2)
        norm=grab(me.corner_normals,'vector',3)
        loops=grab(me.loop_triangles,'loops',3,'i')
        _,keep,inverse=np.unique(np.hstack((idx,uv,norm.round(4))),axis=0,return_index=True,return_inverse=True)
        vid=idx[keep,0]
        assert len(vid)<65535
        pos=grab(me.vertices,'co',3)[vid]
        joints=np.zeros((len(me.vertices),4),'B')
        weights=np.zeros_like(joints)
        for i,v in enumerate(me.vertices):
            groups=sorted((g for g in v.groups if g.weight>0),key=lambda g:-g.weight)[:4]
            total=sum(g.weight for g in groups)
            for k,g in enumerate(groups):
                joints[i,k]=g.group
                weights[i,k]=round(255*g.weight/total)
            weights[i,0]=int(weights[i,0])+255-int(weights[i].sum())
        def convert(a):return a[:,[0,2,1]]*[1,1,-1]
        attrs=dict(POSITION=self.array(convert(pos),limits=True),NORMAL=self.array(np.round(convert(norm[keep])*2048)/2048),
                   TEXCOORD_0=self.array(np.clip(uv[keep]*65535,0,65535).round(),'H',True),
                   WEIGHTS_0=self.array(weights[vid],'B',True),JOINTS_0=self.array(joints[vid],'B'))
        prim=dict(attributes=attrs,indices=self.array(inverse.ravel()[loops.ravel()],'H'),material=mat)
        self.doc['scenes'][0]['nodes'].append(len(self.doc['nodes']))
        self.doc['nodes'].append(dict(name=name,skin=0,mesh=len(self.doc['meshes'])))
        self.doc['meshes'].append(dict(name=name,primitives=[prim]))
    def clip(self,name,times,tracks):
        t=self.array(times,limits=True)
        anim=dict(name=name,samplers=[],channels=[])
        for (bone,path),values in tracks.items():
            anim['channels'].append(dict(sampler=len(anim['samplers']),target=dict(node=self.ids[bone],path=path)))
            anim['samplers'].append(dict(input=t,output=self.array(values)))
        self.doc['animations'].append(anim)
    def write(self,path):
        self.doc['buffers']=[dict(byteLength=len(self.data))]
        desc=json.dumps(self.doc,separators=(',',':')).encode()
        desc+=b' '*(-len(desc)%4)
        raw=(struct.pack('<4s4I',b'glTF',2,28+len(desc)+len(self.data),len(desc),0x4e4f534a)+
                         desc+struct.pack('<I4s',len(self.data),b'BIN\0')+self.data)

        encoded=subprocess.run(['node',str(Path(__file__).with_name('compress.mjs'))],
                               input=raw,stdout=subprocess.PIPE,check=True).stdout
        assert len(encoded)<=1200000,len(encoded)
        path.write_bytes(encoded)
