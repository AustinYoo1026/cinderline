"""Run Blender after poses.ts with -- .poses renders [roster|beauty|motion|weapons|legs|third] [id ...].
Apply the actual Three.js joint matrices, including procedural IK, to the exported vertices.
Use the GLB shaders for the agent, approximate the scene lighting and gun materials.
"""
import bpy,sys,math,blf,imbuf,json,tempfile
import numpy as np
from pathlib import Path
from mathutils import Vector as V


def scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc=bpy.context.scene
    sc.render.engine='CYCLES'
    sc.cycles.device='CPU'
    sc.cycles.samples=4
    sc.cycles.max_bounces=2
    sc.cycles.use_denoising=True
    sc.world=bpy.data.worlds.new("Sky")
    sc.world.color=(.38,.42,.48)
    sc.view_settings.view_transform='AgX'
    sc.view_settings.look='AgX - Medium High Contrast'
    cam=bpy.data.objects.new("camera",bpy.data.cameras.new("lens"))
    sc.collection.objects.link(cam)
    sc.camera=cam
    cam.data.clip_start=.02
    for x,y,z,e,size,color in [(2,3,4,240,2.2,(1,.85,.71)),(-3,2,2,115,2.5,(.76,.85,1)),(-1,-3,3,310,1.5,(.7,.83,1))]:
        light=bpy.data.lights.new('soft','AREA')
        light.energy=e
        light.shape='DISK'
        light.size=size
        light.color=color
        o=bpy.data.objects.new('light',light)
        sc.collection.objects.link(o)
        o.location=(x,y,z)
        o.rotation_euler=(V((0,0,1.25))-o.location).to_track_quat('-Z','Y').to_euler()
    return sc


def render(sc,path,w,h,eye,at,angle):
    cam=sc.camera
    cam.location=eye
    cam.rotation_euler=(V(at)-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.sensor_fit='VERTICAL'
    cam.data.angle=math.radians(angle)
    sc.render.resolution_x=w
    sc.render.resolution_y=h
    sc.render.resolution_percentage=100
    sc.render.filepath=path+'.png'
    bpy.ops.render.render(write_still=True)
args=sys.argv[sys.argv.index('--')+1:]
src=Path(args[0])
out=Path(args[1]).resolve()
out.mkdir(exist_ok=True,parents=True)
mode=args[2]
which=args[3:] or sorted(path.stem for path in src.glob('*.json'))
guns=list(json.load(open('client/src/weapon-points.json')))


def actor(name):
    global sc,poses,materials
    sc=scene()
    poses=json.loads((src/(name+'.json')).read_text())
    bpy.ops.import_scene.gltf(filepath=str(Path('client/public/models/agents',name+'.glb').resolve()))
    materials={x.name:x.active_material for x in sc.objects if x.type=='MESH'}
    for x in list(sc.objects):
        if x.type in ('ARMATURE','MESH'):bpy.data.objects.remove(x,do_unlink=True)
    for k in ('body','arms'):
        m=materials[k]
        bsdf=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
        m.node_tree.links.new(bsdf.outputs[0],next(n for n in m.node_tree.nodes if n.type=='OUTPUT_MATERIAL').inputs[0])


def load(shot):
    for x in list(sc.objects):
        if x.type=='MESH':
            me=x.data
            bpy.data.objects.remove(x,do_unlink=True)
            bpy.data.meshes.remove(me)
    for ob in poses[shot]:
        arr=np.fromfile(src/(str(ob['mesh'])+'.bin'),np.float32)
        n=int(arr[0])
        v=np.ones((n,4),np.float32)
        v[:,:3]=arr[1:1+3*n].reshape(-1,3)
        normals=np.zeros_like(v)
        normals[:,:3]=arr[1+3*n:1+6*n].reshape(-1,3)
        arr=arr[1+6*n:]
        if ob['bones']:
            uv=arr[:n*2].reshape(-1,2)/65535
            uv[:,1]=1-uv[:,1]
            ids=arr[n*2:n*6].reshape(-1,4).astype(int)
            w=arr[n*6:n*10].reshape(-1,4)/255
            arr=arr[n*10:]
            mats=np.array(ob['bones']).reshape(-1,4,4)
            v=np.einsum('ni,nk,nkij->nj',v,w,mats[ids])
            normals=np.einsum('ni,nk,nkij->nj',normals,w,mats[ids])
        else:
            transform=np.array(ob['matrix']).reshape(4,4)
            v=v@transform
            normals=normals@np.linalg.inv(transform).T
        coords=v[:,[0,2,1]]*[1,-1,1]
        tri=arr.astype(np.int32).reshape(-1,3)
        me=bpy.data.meshes.new('pose')
        me.vertices.add(n)
        me.vertices.foreach_set('co',coords.astype('f').ravel())
        me.loops.add(tri.size)
        me.loops.foreach_set('vertex_index',tri.ravel())
        me.polygons.add(len(tri))
        me.polygons.foreach_set('loop_start',np.arange(0,tri.size,3,dtype='i'))
        me.update()
        if ob['bones']:
            me.uv_layers.new().data.foreach_set('uv',uv[tri.ravel()].ravel())
            me.polygons.foreach_set('use_smooth',np.ones(len(tri),bool))
        me.update()
        normals=normals[:,[0,2,1]]*[1,-1,1]
        normals/=np.maximum(1e-7,np.linalg.norm(normals,axis=1,keepdims=True))
        me.polygons.foreach_set('use_smooth',np.ones(len(tri),bool))
        me.normals_split_custom_set_from_vertices(normals)
        key=ob['material']
        if key not in materials:
            mat=bpy.data.materials.new(key)
            mat.diffuse_color=(*[(i/255)**2.2 for i in bytes.fromhex(key)],1)
            mat.use_nodes=True
            bsdf=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
            bsdf.inputs['Base Color'].default_value=mat.diffuse_color
            bsdf.inputs['Roughness'].default_value=.47
            materials[key]=mat
        me.materials.append(materials[key])
        obj=bpy.data.objects.new('pose',me)
        sc.collection.objects.link(obj)

tmp=tempfile.TemporaryDirectory(dir=Path.cwd())


def caption(w,text):
    buf=imbuf.new((w,27))
    with blf.bind_imbuf(0,buf):
        blf.position(0,10,8,0)
        blf.size(0,13)
        blf.color(0,.85,.89,.94,1)
        blf.draw_buffer(0,text)
    path=tmp.name+'/title.png'
    imbuf.write(buf,filepath=path)
    image=bpy.data.images.load(path,check_existing=False)
    rgba=np.empty((27,w,4),np.float32)
    image.pixels.foreach_get(rgba.ravel())
    bpy.data.images.remove(image)
    rgba[:,:,:3]=rgba[:,:,:3]*rgba[:,:,3:]+np.array([.09,.11,.13])*(1-rgba[:,:,3:])
    rgba[:,:,3]=1
    return rgba



def draw(shot,view,w,h,samples=4):
    load(shot)
    path=tmp.name+'/frame'
    sc.cycles.samples=samples
    if view=='face':
        # The head origin follows the root in idle. Centre the portrait on the eyes.
        head=next(o for o in poses[shot] if o['bones'])
        offset=np.array(head['bones']).reshape(-1,4,4)[5,3,1]
        render(sc,path,w,h,(.34,.95,1.684+offset),(0,0,1.679+offset),25 if name in ('bailiff','semaphore','fathom') else 23)
    elif shot=='death':render(sc,path,w,h,(2.93,3.4,2.8),(0,-.36,.24),33)
    elif view=='front':render(sc,path,w,h,(.68,4.1,1.26),(0,0,.91),28)
    elif view=='profile':render(sc,path,w,h,(-4.12,.04,1.27),(0,.24,.91),28)
    elif view=='cuffs':render(sc,path,w,h,(-.09,-.325,.211),(-.09,.2,.133),48)
    elif view=='body':render(sc,path,w,h,(1.87,3.66,1.29),(0,0,.91),28)
    elif view=='back':render(sc,path,w,h,(-1.82,-3.84,1.55),(0,0,.91),28)
    elif view=='trigger':render(sc,path,w,h,(1.04,.46,1.36),(.065,.353,1.36),14)
    elif view=='side':render(sc,path,w,h,(-1.75,.3,1.466),(0,.37,1.337),21)
    else:
        origin={'hip':(.15,.42,-.15),'ads':(0,.34,-.105),'free':(.05,.42,-.24),
                                        'live':(.17,.46,-.2),'kit':(.09,.42,-.29)}[view]
        if view in ('live','kit'):
            scale=.82 if view=='live' else .95
            for ob in sc.objects:
                if ob.type=='MESH':
                    ob.scale=(scale,)*3
                    ob.rotation_euler.z=.05 if view=='live' else 0
        eye=-V(origin)
        render(sc,path,w,h,eye,eye+V((0,1,0)),75 if view in ('live','kit') else 54)
    frame=bpy.data.images.load(path+'.png',check_existing=False)
    buff=np.empty(w*h*4,np.float32)
    frame.pixels.foreach_get(buff)
    bpy.data.images.remove(frame)
    label=shot.replace('gun-','').replace('body-','')
    if label[-1].isdigit():
        idx=int(label[-1])
        label=label[:-1]
        label+='  %02d%%'%(([7,20,29,43,58,69,80,94] if label=='reload' else [12,36,61,87])[idx])
    if view=='face':label='Portrait'
    title=name.upper()+'    /    '+label+'    /    '+view.upper()
    return np.vstack([buff.reshape(h,w,4),caption(w,title)])


def sheet(label,rows):
    buf=np.vstack([np.hstack(r) for r in rows[::-1]])
    img=bpy.data.images.new(label,buf.shape[1],buf.shape[0])
    img.pixels.foreach_set(buf.ravel())
    sc.render.image_settings.file_format='JPEG'
    sc.render.image_settings.quality=94
    sc.view_settings.view_transform='Standard'
    sc.view_settings.look='None'
    folder=src if label.endswith('-checks') else out
    img.save_render(str(folder/(label+'.jpg')),scene=sc)
    sc.render.image_settings.file_format="PNG"
    sc.view_settings.view_transform="AgX"
    sc.view_settings.look="AgX - Medium High Contrast"
    bpy.data.images.remove(img)
    print('SHEET',label,flush=True)
faces=[]
lines=[]
views=[]
for name in which:
    actor(name)
    if mode=='roster':
        row=[draw('idle',view,w,548,8) for view,w in [('front',250),('profile',382),('back',250)]]
        details=np.vstack([draw('prepare2','cuffs',394,199,8),draw('idle','face',394,322,12)])
        sheet(name,[row+[details]])
        sheet(name+'-checks',[[draw(shot,'body',210,360,3) for shot in ['run','crouch','far']]])
    if mode in ('quick','beauty'):
        s=5 if mode=='quick' else 12
        faces.append(draw('idle','face',368,392,s))
        lines.append([draw('idle','body',305,608,s),draw('idle','back',305,608,s)])
        views.append([draw(shot,view,560,315,s) for shot,view in [('holdShort2','hip'),('holdLong2','hip'),('prepare2','free')]])
    if mode in ('motion','quick'):
        shots=[]
        for clip in ['holdShort','holdLong','holdMelee','equip','reload','inspect','prepare','cast','ultimate','empty','sprint','cancel']:
            for i in range(8 if clip=='reload' or clip.startswith('hold') else 4):
                view='hip' if clip in ('holdShort','holdLong','holdMelee','equip','reload','inspect','cancel') else 'free'
                if clip.startswith('hold') and i>=4:
                    i-=4
                    view='ads'
                shots.append(draw(clip+str(i),view,320,180))
        sheet(name+'-motion',[shots[i:i+4] for i in range(0,len(shots),4)])
    if mode in ('weapons','third','trigger'):
        rows=[]
        for gun in guns:
            row=[]
            for shot,view in ([('body-'+gun,'side' if mode=='third' else 'trigger')] if mode!='weapons' else [('gun-'+gun,'hip'),('gun-'+gun,'ads'),('gun-'+gun,'live'),('reload-'+gun if gun!='pick' else 'prepare2','hip' if gun!='pick' else 'kit')]):
                row.append(draw(shot,view,400 if mode!='weapons' else 320,225 if mode!='weapons' else 180))
            rows.append(row)
        sheet(name+'-'+mode,[sum(rows[i:i+3],[]) for i in range(0,len(rows),3)] if mode!='weapons' else rows)
    if mode=='legs':
        sheet(name+'-legs',[[draw(clip,'body',256,480) for clip in row] for row in [('idle','far','run','crouch'),('strafeL','strafeR','back','death')]])
if faces:
    sheet('portraits',[faces])
    sheet('field',[sum(lines,[])[::2],sum(lines,[])[1::2]])
    sheet('hands',views)

if mode=='roster' and len(which)==30:
    # A pair of indexes for direct lineup comparisons. Keep the full poses,
    # profile, gloves and rear equipment on the individual character sheets.
    def crop(name,left,width,height):
        frame=bpy.data.images.load(str(out/(name+'.jpg')),check_existing=False)
        w,h=frame.size
        buf=np.empty((h,w,4),'f')
        frame.pixels.foreach_get(buf.ravel())
        bpy.data.images.remove(frame)
        return buf[-height:,left:left+width].copy()
    for label,x,w,h in [('lineup',0,250,575),('faces',882,394,349)]:
        sheet(label,[[crop(n,x,w,h) for n in which[i:i+6]] for i in range(0,30,6)])
