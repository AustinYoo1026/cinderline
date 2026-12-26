"""Parametric clothing panels, closed sweeps and painted PBR trim sheets."""
import bpy
import numpy as np
from math import sin, cos, pi, tau, sqrt
from mathutils import Vector as V, Euler
from pathlib import Path
from tempfile import TemporaryDirectory

X, Y, Z = V((1,0,0)), V((0,1,0)), V((0,0,1))
SIDES = [(1,'R'),(-1,'L')]

def mix(a,b,k):
    return {a:1-k,b:k} if 0 < k < 1 else {a if k<=0 else b:1}

def tint(c, scale):
    return ''.join('%02x'%min(255,round(int(c[i:i+2],16)*scale)) for i in (0,2,4))

class Atlas:
    """Large panels for textiles & face, small swatches for hardware and piping.
    UV padding is included in the paint so that minification doesn't expose black gutters."""
    def __init__(self, palette, first, who):
        self.who = who
        self.first = first
        self.rect = {}
        self.pix = np.zeros((4,1024,1024,3),np.uint8)
        self.rng = np.random.default_rng(43)
        panels = ['glove','grip','coat','pad','accent','strap','steel','trim'] if first else [
            'coat','pants','face','strap','pad','hair','accent','glove']
        for i,key in enumerate(panels):
            self.paint(key,palette[key],i%4*256,i//4*384,256,384)
        for i,key in enumerate(k for k in palette if k not in panels):
            assert i < 32
            self.paint(key,palette[key],(i%8)*128,768+i//8*64,128,64)

    def paint(self,key,c,x,y,w,h):
        pad = 9 if w>128 else 5
        self.rect[key] = np.array([x+pad,y+pad,w-2*pad,h-2*pad])/1024
        j,i = np.mgrid[:h,:w]
        u,v = (i-pad)/(w-2*pad),(j-pad)/(h-2*pad)
        rgb = np.array([int(c[t:t+2],16) for t in (0,2,4)])
        noise = self.rng.normal(size=(h,w))*.14
        d = np.minimum.reduce([u,1-u,v,1-v])
        def bell(x,r): return np.exp(-(x/r)**2)
        grain = (.5*sin(1) + np.sin(i*.055+j*.031)*np.cos(i*.022-j*.05)+.5*np.sin(i*.22+j*.1))
        metal = key in ('steel','copper','brass','rivet','mask','glass','shade')
        rough,metallic = (.37,.72) if metal else (.72,0)
        ao = 1-.22*bell(d,.067)
        light = .96+.04*noise+.062*grain+.18*bell(d,.014)+.13*v-.1*bell(d,.085)
        height = .09*noise
        if key in ('face','skin','lip','ear'):
            light = .99 + .018*noise
            height *= .35
            rough = .55
            if key=='face':
                # Front of the head is the middle of the unwrap. Socket shadow, beard,
                # cheek flush, high points, small scattered sun spots.
                a = abs(u-.5)
                spot = lambda x,y,w,h:bell(a-x,w)*bell(v-y,h)
                light += .09*spot(.035,.68,.1,.12) - .36*spot(.101,.51,.05,.064)
                light += .09*spot(.13,.415,.045,.034) - .14*spot(.145,.285,.035,.095)
                light -= .16*spot(.036,.14,.1,.11) + .12*spot(0,.31,.034,.029)
                light -= (noise>.27)*.22*spot(.115,.387,.06,.046)
                # Paint landmarks under the raised features. They survive the
                # removal of small geometry at the distance switch.
                eye=spot(.104,.512,.045,.014)
                brow=spot(.109,.576+.14*(a-.10),.057,.015)
                light-=.52*eye+.53*brow+.47*spot(0,.227,.065,.011)
                if self.who in ('wick','tumbler','foreman','fathom','bailiff','orrery'):
                    for wrinkle in (.445,.438,.428):
                        light-=.21*spot(.159,wrinkle+.3*(a-.15),.026,.003)
                    light-=.13*spot(.054,.674,.083,.006)
                if self.who in ('pane','maul'):
                    scar=bell(u-.38-v*.089,.005)*bell(v-.373,.078)
                    light+=.34*scar
                    height-=1.4*scar
                rgb = rgb*(1+spot(.125,.39,.055,.058)[:,:,None]*[.07,-.09,-.1])
                light-=.15*spot(.11,.456,.049,.009)+.13*spot(.075,.31,.012,.04)
                light+=.105*spot(.012,.47,.013,.14)+.07*spot(.05,.16,.05,.021)
        elif key in ('hair','lock','brow'):
            strands = np.sin(i*1.8+2*np.sin(j*.06+i*.07))
            height += strands*.32
            light += .17*strands+.12*np.cos(i*.37+j*.034)
        elif key in ('coat','pants','pad','strap','glove','grip','accent','trim','patch','boot'):
            # Raised welts with two rows of thread, twill and embossed grip diamonds.
            edge = np.minimum(u,1-u)
            welt = bell(edge-.042,.011)
            thread = bell(edge-.07,.006)*(np.sin(j*.64) > -.38)
            weave = np.sin((i+j)*1.7)*np.cos(j*1.42)
            height += .19*weave + 1.7*welt + .8*thread
            light += .06*weave - .24*welt + .54*thread
            ao -= .28*welt
            if key in ('pad','boot','glove','grip','strap'):
                rough = .52
                height += .18*noise
                if key=='grip':
                    ridges = (np.cos(i*.56+j*.63)+np.cos(i*.56-j*.63))
                    height += .29*ridges
                    light += ridges*.048
            if key in ('coat','pants','accent','glove','pad'):
                fold = v*20+np.sin(9*u+v*3)+.5*np.sin(21*u-5*v)
                crease = bell(np.sin(fold),.28)*np.cos(7*u+v*4)**4
                height -= 1.15*crease
                light -= .13*crease
                ao -= .13*crease
                # Bias-cut reinforcement. Narrow broken topstitch inside a pressed seam.
                if key in ('pants','coat','glove'):
                    distance=abs(abs(u-.5)-.264-.036*np.maximum(0,.63-v))
                    seam=bell(distance,.006)
                    stitch=bell(distance-.014,.003)*(np.sin(v*170)>-.45)
                    light+=.33*stitch-.24*seam
                    height+=.88*stitch-1.35*seam
                if self.who in ('maul','stoker','foreman','farrier') and key in ('pants','pad','coat'):
                    dust=np.clip(.5+.25*grain,0,1)*bell(v,.26)
                    rgb=rgb*(1-dust[:,:,None]*.36)+np.array([185,103,57])*dust[:,:,None]*.36
        elif metal or key=='stone':
            scuff = bell(np.sin(.26*j+.067*i+.5*np.sin(i*.017)+.05*noise),.08)*bell(grain-.7,.43)
            light += .32*scuff + .22*bell(d,.025)
            height += .48*scuff
            rough += .12*scuff
        elif key in ('glow','white','pupil','eye','ink','iris'):
            light,ao,height = np.ones_like(d),np.ones_like(d),height*.04
            rough = .3
        dy,dx = np.gradient(height)
        # Bake short-range horizon occlusion from the same high-resolution
        # relief as the tangent normals. Four horizons, 1/3/8 texel radii.
        if w>128 and key not in ('hair','face'):
            for axis in (0,1):
                for direction in (-1,1):
                    slope=np.maximum.reduce([(np.roll(height,r*direction,axis)-height)/r for r in (1,3,8)])
                    ao-=.105*np.clip(slope,0,1)
        normal = np.stack([-dx,-dy,np.ones_like(d)],-1)
        normal /= np.linalg.norm(normal,axis=-1,keepdims=True)
        tile = self.pix[:,y:y+h,x:x+w]
        tile[0] = np.clip(rgb*light[:,:,None],0,255)
        tile[1] = (normal+1)*127.5
        tile[2,:,:,0] = np.clip(ao*255,0,255)
        tile[2,:,:,1] = np.clip((rough+.03*noise+.04*grain)*255,0,255)
        tile[2,:,:,2] = metallic*255
        if key=='glow': tile[3] = rgb

    def webp(self):
        with TemporaryDirectory(dir=Path.cwd()) as folder:
            sc=bpy.context.scene
            sc.render.image_settings.file_format='WEBP'
            sc.view_settings.view_transform='Standard'
            im=bpy.data.images.new("atlas",1024,1024,alpha=False)
            path=Path(folder)/'texture.webp'
            for k,pix in enumerate(self.pix):
                sc.render.image_settings.quality=[88,80,80,94][k]
                factor=4 if k==3 else 2 if self.first else 1
                res=1024//factor
                im.scale(res,res)
                if factor>1:pix=pix.reshape(res,factor,res,factor,3).mean((1,3))
                rgba=np.ones((res,res,4),np.float32)
                rgba[:,:,:3]=pix[::-1]/255
                im.pixels.foreach_set(rgba.ravel())
                im.save_render(str(path),scene=sc)
                yield path.read_bytes()
            bpy.data.images.remove(im)

class Mesh:
    def __init__(self,atlas,first=False):
        self.atlas, self.first = atlas,first
        self.v,self.f,self.w,self.uv,self.smooth = [],[],[],[],[]
    def face(self,ids,uv,key,smooth=True):
        rect=self.atlas.rect[key]
        self.f.append(ids)
        self.smooth.append(smooth)
        self.uv.extend(rect[:2]+np.array(uv)*rect[2:])
    def loft(self,rings,key,n=12,side=X,axis=None,power=1,warp=None,smooth=True,panel=False):
        """Cross-sections along a transported frame. Caps share positions and weights."""
        base=len(self.v)
        pts=[V(r[0]) for r in rings]
        for i,(p,a,b,w) in enumerate(rings):
            t=i/(len(rings)-1)
            d=axis if axis is not None else (pts[min(len(pts)-1,i+1)]-pts[max(i-1,0)]).normalized()
            side=side-d*side.dot(d)
            side=side.normalized() if side.length>.001 else d.orthogonal().normalized()
            up=d.cross(side)
            for k in range(n):
                angle=tau*k/n-pi/2
                x,y=cos(angle),sin(angle)
                if power!=1:
                    x*=max(abs(x),1e-8)**(power-1)
                    y*=max(abs(y),1e-8)**(power-1)
                pos=pts[i]+side*(x*a)+up*(y*b)
                self.v.append(warp(pos,t,angle,i) if warp else pos)
                self.w.append({w:1} if isinstance(w,str) else w)
                if i:
                    l=base+n*i+k
                    r=base+n*i+(k+1)%n
                    u,v=k/n,(k+1)/n
                    h=(i-1)/(len(rings)-1)
                    self.face((l-n,r-n,r,l),[(u,h),(v,h),(v,t),(u,t)],key,smooth)
        for idx,order in [(base,range(n-1,-1,-1)),(base+len(rings)*n-n,range(n))]:
            if panel:
                # Cap curved hems across their thickness. A single fan would
                # span the wearer or cut straight across pleats.
                for k in range(n//2):
                    strip=list(dict.fromkeys([k,k+1,(-k-1)%n,(-k)%n]))
                    if idx==base:strip.reverse()
                    self.face([idx+t for t in strip],[(.5+.43*cos(tau*t/n),.5+.43*sin(tau*t/n)) for t in strip],key,False)
                continue
            self.face([idx+k for k in order],[(.5+.43*cos(tau*k/n),.5+.43*sin(tau*k/n)) for k in order],key,False)
    def ball(self,p,r,w,key,n=8,rows=4,rot=(0,0,0)):
        if isinstance(r,(int,float)):r=(r,)*3
        m=Euler(rot).to_matrix()
        rings=[]
        for i in range(rows+1):
            t=(i/rows-.5)*3.06
            rings.append((V(p)+m@Z*(r[2]*sin(t)),r[0]*cos(t),r[1]*cos(t),w))
        self.loft(rings,key,n,m@X,m@Z)
    def box(self,p,dims,w,key,rot=(0,0,0),bevel=.12):
        m=Euler(rot).to_matrix()
        a,b,c=V(dims)*.5
        e=min(a,b,c)*bevel*2
        rings=[(V(p)+m@Z*z,a-k,b-k,w) for z,k in [(-c,e),(-c+e,0),(c-e,0),(c,e)]]
        self.loft(rings,key,8,m@X,m@Z,.16,smooth=False)
    def cord(self,pts,r,w,key,n=6,side=X):
        self.loft([(p,r,r,w) for p in pts],key,n,side)
    def strip(self,pts,width,depth,w,key,side=X,n=8):
        self.loft([(p,width/2,depth/2,w) for p in pts],key,n,side,power=.3)
    def blender(self,name,joints):
        me=bpy.data.meshes.new(name)
        me.from_pydata(self.v,[],self.f)
        ob=bpy.data.objects.new(name,me)
        bpy.context.collection.objects.link(ob)
        me.polygons.foreach_set("use_smooth",self.smooth)
        me.uv_layers.new().data.foreach_set('uv',np.asarray(self.uv,np.float32).ravel())
        groups={k:ob.vertex_groups.new(name=k) for k in joints}
        for i,weights in enumerate(self.w):
            for bone,value in weights.items():groups[bone].add([i],value,'REPLACE')
        me.update()
        return ob
