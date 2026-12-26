"""Identify the connected islands belonging to detachable magazines in the supplied guns.
Only index ranges travel with the rig. The gun geometry stays in its own GLB."""
from pathlib import Path
import struct,json
import numpy as np

# Allowed longitudinal span, max height, and how low the island must reach, cm.
WINDOWS={
 'tern':(11,24,9.4,0),'sextant':(9,19,10,0),'loom':(7,16,10.3,0),'cadence':(-18,-11,10,0),
 'thrum':(8.8,15,9.6,0),'rockfall':(9.6,19.4,11,0),'plumb':(8.4,17,10.7,1),
 'meridian':(9.3,20,11.3,1),'kiln':(13,23,7.3,0),'wasp':(-2.2,2.4,7.5,-6),
 'chatter':(-2.3,2.3,9.5,-7),'pip':(-3.3,1.8,-1.9,-2),'latch':(-3.3,1.2,-2.2,-3),
 'murmur':(-3.2,1.7,-3.1,-4)
}

def magazines():
    result={}
    for gun,(back,front,high,low) in WINDOWS.items():
        data=(Path(__file__).resolve().parents[2]/'client/public/models/weapons'/(gun+'.glb')).read_bytes()
        length=struct.unpack_from('<I',data,12)[0]
        doc=json.loads(data[20:20+length])
        def acc(i):
            a=doc['accessors'][i]
            view=doc['bufferViews'][a['bufferView']]
            count=a['count']*(3 if a['type']=='VEC3' else 1)
            offset=28+length+view.get('byteOffset',0)+a.get('byteOffset',0)
            return np.frombuffer(data,{5126:'f',5123:'H',5125:'I'}[a['componentType']],count=count,offset=offset)
        parts=[]
        for prim in doc['meshes'][0]['primitives']:
            v=acc(prim['attributes']['POSITION']).reshape(-1,3)*100
            i=acc(prim['indices']).reshape(-1,3)
            _,weld=np.unique(v.round(3),axis=0,return_inverse=True)
            roots=np.arange(len(v))
            def root(a):
                while roots[a]!=a:a=roots[a]
                return a
            for a,b,c in weld[i]:roots[root(b)]=roots[root(c)]=root(a)
            ids=np.array([root(a) for a in weld])
            take=np.zeros(len(v),bool)
            for island in set(ids):
                points=v[ids==island]
                _,y,z=points.min(0)
                _,Y,Z=points.max(0)
                take[island]=z>=back and Z<=front and Y<=high and y<=low
            # Pairs of index offsets, end exclusive.
            edges=np.nonzero(np.diff(np.r_[False,take[ids[i[:,0]]],False]))[0]*3
            parts.append(edges.tolist())
        assert any(parts),gun
        result[gun]=parts
    return result
