"""Rest frames are world-aligned. Animation is authored in metres, Z up, +Y forward."""
import numpy as np
from math import sin, cos, pi, tau, sqrt
from mathutils import Euler, Vector as V
from surface import SIDES, Y
from mathutils import Matrix
from limbs import fingers
from pack import game

def skeleton(w):
    j={}
    def add(b,h,t,parent):
        j[b]=(V(h),V(t),parent)
    add('root',(0,0,0),(0,0,.1),None)
    add('hips',(0,0,.95),(0,0,1.07),'root')
    add('spine',(0,0,1.07),(0,0,1.24),'hips')
    add('chest',(0,0,1.24),(0,0,1.47),'spine')
    add('neck',(0,0,1.47),(0,0,1.55),'chest')
    add('head',(0,0,1.55),(0,0,1.76),'neck')
    add('hold',(.065,.337,1.36),(.065,.44,1.36),'chest')
    for k in ('feed','contact'):add(k,j['hold'][0],j['hold'][1],'hold')
    add('tailB',(0,-.12,1.36),(0,-.2,.8),'chest')
    for s,n in SIDES:
        x=.093*w*s
        add('thigh'+n,(x,0,.93),(x,.012,.5),'hips')
        add('shin'+n,(x,.012,.5),(x,-.01,.09),'thigh'+n)
        add('foot'+n,(x,-.01,.09),(x,.15,.03),'shin'+n)
        add('tail'+n,(x,-.06,.98),(x,-.1,.5),'hips')
        sh=V((.182*w*s,0,1.421))
        el=sh+Y*.31
        wr=el+Y*.28
        add('arm'+n,sh,el,'chest')
        add('fore'+n,el,wr,'arm'+n)
        add('hand'+n,wr,wr+Y*.08,'fore'+n)
        add('target'+n,wr,wr+Y*.08,'hold')
        for i,curve in enumerate(fingers(s)):
            a,b,c=[wr+V((s*x,y,z)) for x,y,z in curve[::2]]
            add(f'digit{n}{i}',a,b,'hand'+n)
            add(f'tip{n}{i}',b,c,f'digit{n}{i}')
    return j


def elbow(start,end,pole,a,b):
    d=end-start
    length=min(a+b-.002,max(.01,d.length))
    d.normalize()
    along=(a*a-b*b+length*length)/(2*length)
    bend=(pole-d*pole.dot(d)).normalized()
    return start+d*along+bend*sqrt(max(0,a*a-along*along))

def rot(e):
    return Euler(e).to_matrix()

def target(pos,angles=(0,0,0),spread=0):
    return (V(pos),rot(angles),spread)

def hands(r,l):
    return dict(R=target(V(r)-V((.065,.337,.12)),(.12,-.22,-.65),.8),
                L=target(V(l)-V((.065,.337,.12)),(.12,.22,.65),.8))

LONG=dict(R=target((.032,-.067,.009)),L=target((-.01,.224,.04),(0,-1.34,0)))
REST=dict(R=target((.163,.044,.059),(.45,-.37,.36),.68),
          L=target((-.237,.062,.05),(.39,.44,-.37),.69))

def merge(*values):
    out={}
    for v in values:out.update(v)
    return out

class Poser:
    def __init__(self,pack):
        self.pack=pack
        self.j=pack.j
    def pose(self,p):
        j=self.j
        frame={}
        def key(bone,r,pos=None):
            q=r.to_quaternion()
            frame[bone,'rotation']=(*(q.x,q.z,-q.y),q.w)
            if pos is not None:frame[bone,'translation']=game(pos)
        def offset(b):return j[b][0]-j[j[b][2]][0]
        hip=j['hips'][0]+V(p.get('at',(0,0,0)))
        tilt=rot(p.get('hips',(0,0,0)))
        key('hips',tilt,hip)
        for b in ('chest','spine','neck','head','tailL','tailR','tailB'):
            key(b,rot(p.get(b,p.get('tails',(0,0,0)) if b.startswith('tail') else (0,0,0))))
        gun=offset('hold')+V(p.get('hold',(0,0,0)))
        cant=rot(p.get('holdrot',(0,0,0)))
        key('hold',cant,gun)
        frame['feed','translation']=game(V(p.get('feed',(0,0,0))))
        frame['contact','translation']=(p.get('contact',0),0,0)
        for s,n in SIDES:
            a,b,c='thigh'+n,'shin'+n,'foot'+n
            f=p.get(c,(0,0,0,0))
            top=hip+tilt@offset(a)
            ankle=j[c][0]+V(f[:3])
            middle=elbow(top,ankle,V((s*.19,1,0)),offset(b).length,offset(c).length)
            upper=offset(b).rotation_difference(middle-top).to_matrix()
            lower=offset(c).rotation_difference(ankle-middle).to_matrix()
            key(a,tilt.transposed()@upper)
            key(b,upper.transposed()@lower)
            key(c,lower.transposed()@rot((f[3],0,-s*.095)))
            # Also bake a conventional arm pose for asset viewers. Runtime solves
            # against the animated grip-relative targets after blending layers.
            a,b,c='arm'+n,'fore'+n,'hand'+n
            at,r,spread=p.get(n,LONG[n])
            key('target'+n,r,at)
            shoulder=offset(a)
            wrist=gun+cant@at
            mid=elbow(shoulder,wrist,V((s*.64,-.22,-.97)),.31,.28)
            upper=Y.rotation_difference(mid-shoulder).to_matrix()
            lower=Y.rotation_difference(wrist-mid).to_matrix()
            key(a,upper)
            key(b,upper.transposed()@lower)
            key(c,lower.transposed()@cant@r)
            for i in range(5):
                k=spread*(.43 if i==4 else .38 if i==0 and s>0 else 1)
                key(f'digit{n}{i}',rot(((1.5-i)*.13*k,0,-s*.72*k)))
                key(f'tip{n}{i}',rot((.06*k,0,-s*1.53*k)))
        return frame

    def clip(self,name,keys):
        frames=[self.pose(p) for _,p in keys]
        tracks={}
        for b,prop in frames[0]:
            high=b.startswith(('target','hold','arm','fore','hand','digit','tip','feed','contact'))
            if high and name in ('idle','walk','run','jump','land','fall','slide','crouch','crouchwalk','strafeR','strafeL','back','hit'):continue
            if not high and name in ('holdLong','holdShort','holdMelee','reload','equip','prepare','cast','cancel','ultimate','empty','inspect'):continue
            if name=='hit' and b not in ('head','chest','spine'):continue
            arr=np.asarray([f[b,prop] for f in frames])
            if prop=='rotation':
                for i in range(1,len(arr)):
                    if arr[i-1]@arr[i]<0:arr[i]*=-1
            tracks[b,prop]=arr
        self.pack.clip(name,[t/30 for t,_ in keys],tracks)

# Foot spacing and lateral weight transfer. The pelvis turns under a stable
# weapon platform. Scouts favour the front foot, guards brace more squarely.
STANCE={
    'cairn':(.32,-.6),'dynamo':(.95,.84),'kestrel':(-.55,.44),'wick':(-.37,-.76),'hollow':(.67,.07),
    'pane':(.61,.66),'stoker':(.87,-.86),'tamp':(.96,-.36),'tithe':(-.95,.88),'glint':(-.33,-.92),'ditto':(-.63,.97),
    'orrery':(-.73,-.83),'foreman':(.68,.37),'sluice':(.76,-.17),'busker':(-.74,.76),'tannin':(.37,.8),
    'maul':(.94,-.66),'lull':(-.94,.19),'burrow':(.67,.93),'breaker':(.52,.74),'bramble':(-.42,.72),
    'fathom':(.16,-.9),'semaphore':(-.51,-.07),'porter':(-.52,.32),'tumbler':(-.56,-.74),'trawl':(.65,.19),
    'tinker':(.44,.61),'balm':(.17,-.75),'bailiff':(.89,.05),'farrier':(.71,.87)
}
def animate(pack,who):
    P=Poser(pack)
    from patterns import MEASURE
    measure=MEASURE.get(who)
    variant=(0 if measure[5]<.97 else 2 if measure[5]<1 else 3 if measure[5]<1.06 else 4) if measure else ('cairn','dynamo','kestrel','wick','hollow').index(who)
    step,poise=STANCE[who]
    S=dict(lean=[.1,.2,.15,.1,.06][variant],bounce=[.018,.035,.028,.026,.014][variant],
           sway=[.04,.07,.06,.09,.03][variant],stride=[.3,.36,.34,.3,.28][variant])
    def gait(n,stride,lift,drop,lean,bounce,pump=False,side=0):
        out=[]
        for i in range(13):
            t=i*tau/12
            def foot(a,s):
                k=max(0,cos(a))
                return (side*sin(a)*stride+s*.035,0 if side else sin(a)*stride,
                        k*lift,-k*.33 if not side else 0)
            p=dict(at=(sin(t)*.018,0,-drop-bounce*(.5+.5*cos(2*t))),
                   hips=(-lean*.5,0,sin(t)*.09),
                   spine=(-lean*.5+drop*.15,S['sway']*.5*sin(t-.2),-sin(t)*.06),
                   chest=(0,0,-sin(t-.21)*.05),head=(lean*.8,0,0),
                   footR=foot(t,1),footL=foot(t+pi,-1),
                   tails=(-lean*1.2-.08*abs(sin(t-.37)),sin(t)*.06,0),
                   tailR=(sin(t-.25)*.27-lean,0,0),tailL=(-sin(t-.25)*.27-lean,0,0))
            if pump:
                for s,letter in SIDES:
                    lift_hand=s*sin(t-.25)
                    p[letter]=target((s*(.18-.045*lift_hand)-.055,.11*lift_hand,.07+.08*lift_hand),
                                     (.42+.38*lift_hand,-.2*s,.47*s),.18)
            out.append((i*n/12,p))
        return out
    for name,side in [('strafeL',-1),('strafeR',1),('back',0)]:
        P.clip(name,gait(24,.149 if side else -.27,.094,.052,.091,.026,side=side))
    idle=[]
    for i in range(5):
        t=i*tau/4
        idle.append((15*i,dict(
            at=(.039*poise,.02*step,-.034-.006*sin(t)-.021*step),footR=(.045+.047*step,-.108+.051*poise,0,-.03),footL=(-.045-.047*step,.106-.05*poise,0,0),
            hips=(0,0,-.12+.18*poise),spine=(.004+.012*sin(t)-.056*step,S['sway']*.3*sin(t)+.04*poise,.05-.18*poise),
            chest=(.01*sin(t)+.043*step,0,.05),head=(.038*step,-.08*poise,.02+.054*step),tails=(.03*sin(t),.03*sin(t+1),0))))
    P.clip('idle',idle)
    P.clip('walk',gait(32,S['stride']*.55,.05,.026,S['lean']*.5,S['bounce']*.6))
    P.clip('run',gait(20,S['stride']*1.04,.15,.071,S['lean'],S['bounce']))
    P.clip('sprint',gait(16,.35,.2,.09,.38,.04,True))
    low=dict(at=(0,-.05,-.479),hips=(-.22,0,-.2),spine=(-.05,0,.1),chest=(.12,0,.1),
             head=(.12,0,0),footR=(.05,-.2,.026,-.145),footL=(-.05,.2,0,0),tails=(-.35,0,0))
    P.clip('crouch',[(0,low),(20,dict(low,at=(0,-.05,-.486))),(40,low)])
    P.clip('crouchwalk',[(f,dict(p,at=(p['at'][0],-.04,p['at'][2]-.417),
                                hips=(-.22,0,p['hips'][2]),chest=(.12,0,0)))
                         for f,p in gait(28,.2,.06,.05,.15,.01)])
    P.clip('jump',[
        (0,dict(at=(0,0,-.12),hips=(-.15,0,0),footR=(0,-.05,.035,-.2),footL=(0,.06,0,0))),
        (5,dict(at=(0,0,.03),footR=(0,-.12,.11,-.7),footL=(0,.12,.18,-.3),spine=(.05,0,0),tails=(.2,0,0))),
        (12,dict(at=(0,0,.02),hips=(-.08,0,0),footR=(0,-.16,.14,-.7),footL=(0,.14,.24,-.2),tails=(.1,0,0)))])
    P.clip('fall',[(i*8,dict(hips=(-.06,0,0),footR=(.02,-.14+.02*sin(i*pi/2),.1,-.55),
                          footL=(-.02,.12,.16,-.25),tails=(-.5+.1*sin(i*pi/2+1),.08*sin(i*pi/2),0)))
                   for i in range(5)])
    P.clip('land',[
        (0,dict(footR=(0,-.05,0,0),footL=(0,.08,0,0))),
        (4,dict(at=(0,0,-.2),hips=(-.25,0,0),chest=(.1,0,0),footR=(.03,-.08,.017,-.1),
                footL=(-.03,.12,0,0),tails=(.15,0,0))),(12,idle[0][1])])
    slide=dict(at=(0,-.1,-.5),hips=(.45,.1,-.35),spine=(-.15,0,.2),chest=(-.12,0,.15),
               head=(-.1,0,0),footR=(.06,.1,.06,.1),footL=(-.02,.62,.05,.5),tails=(-.5,0,0))
    P.clip('slide',[(0,slide),(10,dict(slide,at=(0,-.12,-.53),footL=(-.02,.6,.06,.5),tails=(-.6,.05,0)))])
    wing=hands((.55,.02,.2),(-.55,.02,.2)) if who=='kestrel' else LONG
    P.clip('glide',[(i*10,dict(wing,at=(0,0,.01*sin(i*pi/2)),hips=(-.2,.05*sin(i*pi/2),0),
                           chest=(.15,0,0),footR=(.02,-.3,.12,-.9),footL=(-.02,-.18,.06,-.9),
                           tails=(-1+.12*sin(i*pi/2+1),0,0))) for i in range(5)])
    # Collapse through the knees first. Keep the extended coat from folding under the floor.
    floor=dict(hands((.42,.05,.1),(-.4,.1,.22)),at=(0,-.35,-.779),hips=(1.45,0,.25),
               spine=(.05,.15,.1),head=(.1,.3,.3),footR=(.12,.32,.026,.9),footL=(-.1,.42,.02,1.1),
               tails=(.39,0,0),tailB=(.15,0,0))
    P.clip('death',[(0,LONG),
        (5,dict(hands((.3,.3,.05),(-.3,.3,.12)),at=(0,-.06,-.12),hips=(.15,0,.1),
                spine=(-.2,0,.1),head=(-.4,0,0),footR=(0,-.05,0,0),footL=(0,.1,0,0))),
        (12,dict(hands((.36,.2,.12),(-.36,.24,.2)),at=(0,-.24,-.52),hips=(.85,0,.2),
                 head=(-.3,.1,.1),footR=(.06,.15,0,.2),footL=(-.05,.25,0,.4))),
        (18,floor),(21,dict(floor,at=(0,-.36,-.757))),(25,floor)])
    P.clip('hit',[(0,{}),(2,dict(chest=(.12,.07,.04),spine=(.04,0,0),head=(.04,0,0))),
                  (4,dict(chest=(.059,0,.023),head=(.15,-.07,.08))),
                  (7,dict(chest=(-.034,-.013,0),head=(.04,0,0))),(11,{})])
    for name,hands_pose in [('holdLong',LONG),('holdShort',dict(L=target((-.05,-.054,-.009)))),
                          ('holdMelee',dict(L=REST['L'])),('empty',REST)]:
        P.clip(name,[(i*15,merge(hands_pose,dict(hold=(.001*sin(t),0,-.004*sin(t)),holdrot=(.004*sin(t),-.23 if name=="holdMelee" else 0,.9 if name=="holdMelee" else 0))))
                     for i,t in enumerate([0,pi/2,pi,3*pi/2,tau])])
    def move(at,angles):
        return dict(hold=at,holdrot=angles)
    P.clip('equip',[(0,move((.03,.01,-.135),(-.48,-.3,.14))),
                    (6,move((-.02,.008,.012),(.07,.08,.04))),
                    (9,move((-.009,.018,.018),(.054,.04,-.025))),(13,move((0,0,-.004),(-.02,0,0))),(16,{})])
    P.clip('inspect',[(0,{}),(7,move((0,-.025,-.018),(-.11,0,0))),
        (18,move((-.05,0,.06),(.27,-.6,.45))),(31,move((-.065,0,.059),(.23,-.71,.5))),
        (39,move((-.045,0,.032),(.19,-.33,.26))),(51,move((-.082,0,.064),(.21,.49,.29))),
        (61,move((-.071,0,.062),(.25,.52,.27))),(71,move((.006,.02,-.008),(-.038,-.03,-.04))),(75,{})])
    tilt=move((-.021,.012,.088),(.14,.69,-.19))
    def pull(x,y,z,amount=1,pose=tilt):
        path=V((x,y,z))
        return merge(pose,dict(feed=path,contact=amount,L=target(V((-.04,.101,-.036))+path,(0,-.16,-.1))))
    P.clip('reload',[(0,{}),(5,pull(-.055,0,-.022,.4)),(10,pull(0,0,0)),(13,pull(0,0,0)),
                     (18,pull(0,.012,-.149)),(24,pull(-.087,-.04,-.29)),(28,pull(-.115,-.13,-.46)),
                     (32,pull(-.15,-.089,-.46)),(38,pull(-.066,.02,-.17)),(43,pull(0,.012,-.141)),
                     (48,pull(0,0,0,1,move((-.022,.012,.099),(.19,.71,-.19)))),
                     (51,pull(0,0,0)),(55,pull(-.05,0,-.02,.43,move((-.003,0,.023),(.061,.23,-.1)))),(60,{})])
    def gesture(width,height,reach,lift,open_amount,offset=0):
        gesture_pose={}
        for s,letter in SIDES:
            k=(variant-2)*.019*s
            gesture_pose[letter]=target((s*width-.049,reach+k,height+offset*s),
                    (lift+k*4,-s*(.31+variant*.1),s*(.31+.16*sin(variant))),open_amount)
        return gesture_pose
    # A different leading arm, spread and release height for each kit.
    width=[.145,.174,.198,.131,.162][variant]
    offset=[.03,.055,-.042,-.023,.062][variant]
    ready=gesture(width,.119,.06,.62,.78,offset)
    wind=gesture(.13,.072,.003,.78,.38,-.02)
    throw=gesture(width-.026,.14,.152,.31,1,.058)
    if who in ('kestrel','wick'):
        throw['L']=target((-.102,.152,.17),(.16,.4,-.51),1)
        throw['R']=REST['R']
    else:
        throw['L']=REST['L']
    P.clip('prepare',[(0,ready),(17,gesture(width-.007,.128,.068,.58,.85,offset-.005)),(33,ready)])
    P.clip('cast',[(0,ready),(3,wind),(7,throw),(10,merge(throw,move((0,.018,-.012),(-.08,0,0)))),(18,REST)])
    P.clip('cancel',[(0,ready),(6,wind),(12,REST)])
    P.clip('ultimate',[(0,REST),(7,gesture(.095,.083,.033,.87,.29,.025)),
        (14,gesture(.195,.205,.056,.98,.78,-.025)),(19,gesture(width+.055,.209,.082,.87,.96,-offset)),
        (25,gesture(.144,.161,.17,.23,1,.018)),(31,gesture(.14,.148,.16,.24,.95,.014)),(38,ready)])
