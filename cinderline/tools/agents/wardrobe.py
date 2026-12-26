"""Wardrobe and field equipment."""
from math import acos, sin, cos, pi, tau
from mathutils import Vector as V
from surface import SIDES, Y, Z, mix, tint
from limbs import arms
from portrait import portrait

# primary, accent, emission, canvas trim, leather, trousers, skin, lip, hair, eye, breadth
LOOK={
    'cairn':('27343f','4f93b8','bfe6ff','acc3cc','344759','232c35','bd876c','95544c','241e29','3d6a74',.98),
    'dynamo':('5b3a26','ff8a2b','c8f24a','edb67a','6c422d','38343a','945a3e','753a30','271816','61391f',1),
    'kestrel':('c98f2e','1f7f86','fff0c2','f4d48d','6a3926','2b4043','cd9066','a5574a','482721','33716d',.94),
    'wick':('2d2b28','6f7f3a','ffb347','b7b37a','504538','333532','b48061','8e4b3e','67605a','58462c',1.03),
    'hollow':('6b3b2a','d9cdb4','e0a13c','c9b891','472923','3d2e2d','845443','7d4630','2b201c','422619',1.12)
}
from patterns import crew, MEASURE
LOOK.update({who:look for who,look,role in crew()})
def palette(who):
    coat,accent,glow,trim,pad,pants,skin,lip,hair,iris,_=LOOK[who]
    colors=dict(coat=coat,accent=accent,glow=glow,trim=trim,pad=pad,pants=pants,face=skin,skin=skin,lip=lip,hair=hair,
        iris=iris,ear=tint(lip,.54),brow=tint(hair,.64),lock=tint(hair,1.33),white='cbbba9',pupil='160f10',eye='fffaf0',
        mask='b78a48',brass='c09354',copper='cc733c',steel='647582',stone='8d9fa9',rivet='bfc8c8',ink='17171b',
        strap='302925',boot='332e2b',glove=tint(pad,1.37),grip='242326',patch=tint(coat,1.45))

    if who in ('glint','balm'):colors.update(glove=accent)
    if who=='sluice':colors.update(pants=pad)
    if who=='burrow':colors.update(grain='b39364',glove='76462a')
    if who=='porter':colors.update(glove='fff7dc')
    if who=='pane':colors.update(glove='34484a',grip='19232b')
    colors.update(glass="54858b",shade="172d36",grain="9a6943",bone="eadfc3",wax="913636",felt="717180")
    return colors

def legs(m,j,who,w):
    boot=MEASURE[who][-1] if who in MEASURE else 'high' if who=='cairn' else 'ankle'
    for s,n in SIDES:
        thigh,shin,foot='thigh'+n,'shin'+n,'foot'+n
        x=j[thigh][0].x
        def crease(p,t,a,i):
            p.z+=.009*sin(a*2+i*.82)*sin(pi*t)
            p.x+=.004*sin(a*3+i*.6)
            return p
        profile=[(.21,.05,.05,0),(.25,.061,.064,0),(.275,.058,.059,0),(.285,.063,.067,0),(.311,.059,.059,0),
                 (.365,.066,.067,0),(.408,.059,.061,0),(.433,.063,.065,0),(.45,.055,.056,.1),(.482,.062,.065,.32),
                 (.51,.062,.068,.56),(.54,.06,.061,.82),(.563,.068,.067,1),(.584,.062,.064,1),(.614,.073,.075,1),
                 (.693,.081,.085,1),(.781,.087,.093,1),(.818,.084,.094,1),(.884,.089,.1,1),(.95,.082,.087,1)]
        m.loft([((x,.012*cos((z-.5)*10),z),r*w,h*w,mix(shin,thigh,k)) for z,r,h,k in profile],
               'pad' if who=='sluice' else 'pants',14,axis=Z,warp=crease)
        for z,r,bone in [(.427,.062,shin),(.6,.073,thigh),(.793,.09,thigh)]:
            m.loft([((x,0,d),r*w,(r+.007)*w,bone) for d in (z-.012,z+.012)],'strap',12,axis=Z)
        if boot=='soft':
            m.loft([((x,.05,z),a,.032,shin) for z,a in [(.418,.038),(.46,.058),(.51,.064),(.551,.037)]],'pants',10,axis=Z)
        else:
            m.box((x,.063*w,.48),(.106,.049,.139),shin,'grip',(.09,0,0))
            for z,k,r in [(.448,.1,.071),(.495,.35,.09),(.538,.76,.082)]:
                m.box((x,.084*w,z),(r,.021,.045),shin,'pad' if k!=.35 else 'patch',(.07,0,0))
            m.box((x,.096*w,.508),(.048,.004,.006),shin,'accent')
        covered=who in ('wick','cairn','hollow') or who in MEASURE and MEASURE[who][17] in ('long','coat','tails')
        if not covered and who!='sluice' and (s>0 or boot in ('iron','wader')):
            m.box((x+s*.084*w,-.005,.704),(.052,.124,.158),thigh,'pad',(.08,0,0))
            m.box((x+s*.105*w,.0,.744),(.023,.126,.055),thigh,'patch')
            m.box((x+s*.116*w,.0,.725),(.01,.027,.051),thigh,'strap')
            m.box((x+s*.122*w,.0,.731),(.01,.022,.021),thigh,'brass')
        # A lower strap anchors the cargo flap and interrupts the long inseam.
        m.loft([((x,-.003,z),r*w,(r+.008)*w,thigh) for z,r in [(.637,.08),(.662,.082)]],'pad',12,axis=Z)
        if boot in ('high','iron','wader'):
            h={'high':.391,'iron':.335,'wader':.458}[boot]
            m.loft([((x,-.007,z),r*w,1.13*r*w,shin) for z,r in [(.18,.055),(.254,.064),(h-.058,.072),(h,.072)]],
                   'pad' if boot=='wader' else 'boot',12,axis=Z,power=.82)
            m.loft([((x,-.007,z),.076*w,.084*w,shin) for z in (h-.034,h-.009)],'accent' if boot!='high' else 'pad',12,axis=Z)
        # Heel, welt, toe box and gusset. The lowest ring is the contact plane.
        for key,rows in [('ink',[(0,.049,.128,.041),(.013,.055,.137,.043),(.031,.056,.137,.043)]),
                         ('boot',[(.027,.055,.135,.043),(.057,.056,.134,.043),(.077,.054,.125,.038),
                                  (.092,.052,.099,.016),(.133,.05,.069,-.004),(.17,.052,.06,-.01),(.2,.048,.056,-.01),(.247,.058,.065,-.01)])]:
            if boot=='soft' and key=='boot':rows=rows[:6]+[(.21,.056,.062,-.009)]
            m.loft([((x,y,z),a,b,foot if z<.09 else mix(foot,shin,min(1,(z-.09)*10))) for z,a,b,y in rows],key,14,axis=Z,power=.65)
        if boot=='soft':
            m.loft([((x,-.01,z),.055,.061,shin) for z in (.17,.25)],'pants',12,axis=Z)
            continue
        m.loft([((x,-.01,z),.061,.067,shin) for z in (.218,.241)],'pad',12,axis=Z)
        m.box((x,.124,.064),(.093,.099,.035),foot,'steel' if boot=='iron' else 'grip',(-.16,0,0),.32)
        for i in range(5):
            z=.1+.021*i
            m.cord([(x-.033,.07-.005*i,z-.008),(x,.08-.006*i,z),(x+.033,.07-.005*i,z+.008)],.004,
                   mix(foot,shin,.19*i),'strap' if i!=4 else 'accent',5,Z)

def tails(m,who,w):
    bottom=MEASURE[who][18] if who in MEASURE else {'wick':.365,'hollow':.57,'cairn':.686}[who]
    for s,n in SIDES:
        def cut(p,t,a,i):
            # Flat pattern bent around the hip. The two halves share the back seam.
            u=(cos(a)+1)*.5
            theta=.31+u*2.89+.36*(1-t)
            if who in MEASURE and MEASURE[who][17]=='tails':theta=1.34+u*1.85+.45*(1-t)
            r=.165*w+(.09 if bottom<.56 else .055)*(1-t)+.006*sin(24*u+2*t)+s*sin(a)*.005
            p.x=s*r*sin(theta)
            p.y=r*.81*cos(theta)-.056*(1-t)
            p.z+=.075*(1-t)**3*cos(4*u)
            return p
        start=len(m.v)
        m.loft([((0,0,bottom+(1.035-bottom)*i/7),1,1,'hips') for i in range(8)],'coat',24,axis=Z,warp=cut,panel=True)
        def binding(v):
            k=max(0,min(1,(1.03-v.z)/(1.03-bottom)))
            f=min(1,max(0,.4+v.y*3.8))
            return {'hips':1-k,'thigh'+n:k*f,'tail'+n:k*(1-f)}
        for i in range(start,len(m.v)):
            m.w[i]=binding(m.v[i])
        # Sew the piping to actual panel vertices with identical skin weights.
        for q in (18,14 if s>0 else 22,6):
            path=[m.v[start+24*i+q] for i in range(8)]
            m.loft([(v,.004,.004,binding(v)) for v in path],'accent' if q==18 else 'patch',5)
        if who in ('wick','busker'):
            # Cut and sew the patch on the coat, following the same bend.
            for k in [2,4]:
                def sew(p,t,a,i):
                    u=.39+.108*cos(a) if who=='wick' else .22+.119*cos(a)
                    h=(k+1.52*t)/7
                    q=cut(V((0,0,bottom+(1.035-bottom)*h)),h, acos(2*u-1),i)
                    q+=V((q.x,q.y+.056*(1-h),0)).normalized()*(.011+s*.004*sin(a))
                    return q
                j=len(m.v)
                m.loft([((0,0,i),1,1,'hips') for i in range(4)],'accent' if k==2 else 'patch',12,axis=Z,warp=sew,panel=True)
                for i in range(j,len(m.v)):m.w[i]=binding(m.v[i])

def body(m,j,who):
    w=LOOK[who][-1]
    H,C,S='hips','chest','spine'
    legs(m,j,who,w)
    arms(m,j,who)
    portrait(m,who)
    def cloth(rows,key,n=18,warp=None):
        m.loft([((0,y,z),a*w,b,bone) for z,a,b,y,bone in rows],key,n,axis=Z,warp=warp)
    cloth([(.844,.115,.079,0,H),(.88,.155,.107,0,H),(.966,.171,.118,0,H),(1.046,.145,.103,0,H)],'pants')
    def wrinkle(p,t,a,i):
        p.z+=.011*sin(2*a+i*1.34)*sin(t*pi)
        p.x+=.004*cos(5*a+i*.42)
        return p
    cloth([(.969,.16,.117,0,H),(1.02,.165,.122,0,H),(1.06,.15,.116,0,mix(H,S,.5)),
          (1.098,.155,.117,0,S),(1.121,.143,.109,0,S),(1.142,.15,.114,0,S),(1.162,.146,.11,0,S),
          (1.204,.162,.124,.002,mix(S,C,.22)),(1.258,.174,.127,.004,mix(S,C,.7)),
          (1.315,.185,.14,.006,C),(1.38,.19,.13,.002,C),(1.433,.194,.108,0,C),
          (1.46,.145,.093,0,C),(1.49,.077,.072,0,C)],'pad' if who=='stoker' else 'coat',24,wrinkle)
    cloth([(1.436,.067,.07,0,C),(1.522,.055,.06,0,'neck'),(1.59,.059,.065,.013,'head')],'skin',12)
    if who in ('wick','cairn','hollow'):tails(m,who,w)
    cloth([(.984,.174,.128,0,H),(1,.177,.13,0,H),(1.046,.166,.126,0,H)],'strap')
    m.box((0,.129,1.014),(.101,.023,.064),H,'brass')
    m.box((0,.141,1.014),(.074,.008,.045),H,'grip')
    m.box((0,.147,1.014),(.045,.006,.012),H,'accent')
    if who in MEASURE:
        from tailor import uniform
        uniform(m,j,who,w,cloth)
        return
    # Breastplate, overlapping abdominal lamellae and shoulder webbing.
    m.box((0,.114,1.314),(.24*w,.065,.19),C,'pad',(-.065,0,0),.32)
    for i in range(3):
        m.box((0,.116+.005*i,1.106+.052*i),(.186+.015*i,.039,.059),mix(S,C,.19*i),'grip' if i%2 else 'pad',(-.16,0,0))
    for s,n in SIDES:
        x=.112*s*w
        m.strip([(x,-.127,1.198),(x,-.124,1.373),(x,-.075,1.462),(x,0,1.486),(x,.082,1.456),
                 (x,.132,1.38),(x,.147,1.283),(x,.129,1.212)],.048,.016,C,'strap')
        m.box((x,.148,1.356),(.052,.018,.072),C,'steel',(-.09,0,0))
        m.box((x,.159,1.356),(.036,.009,.043),C,'strap')
        m.box((x,.165,1.356),(.032,.006,.01),C,'accent')
        a=s*1.21
        p=V((.183*w*sin(a),.127*cos(a),.979))
        normal=V((sin(a),cos(a),0))
        for dist,z,dims,key in [(0,0,(.09,.065,.13),'pad'),(.024,.035,(.096,.034,.054),'patch'),(.038,.009,(.024,.015,.061),'strap'),(.046,.009,(.021,.009,.021),'brass')]:
            m.box(p+normal*dist+Z*z,dims,H,key,(0,0,-a))
        m.box((s*.051,.151,1.31),(.092,.024,.098),C,'patch',(0,.23*s,0))
        m.box((s*.041,.166,1.314),(.079,.008,.016),C,'accent',(0,.53*s,0))
        m.box((s*.029,.172,1.304),(.045,.006,.006),C,'glow',(0,.53*s,0))
    collar='accent' if who!='hollow' else 'pad'
    def drape(p,t,a,i):
        p.z+=.021*cos(a-.48)*sin(t*2.4)-.014*sin(2*a+t*6)
        return p
    cloth([(1.401,.139,.127,.006,C),(1.452,.126,.123,0,C),(1.462,.127,.124,0,C),
           (1.482,.112,.111,-.006,C),(1.492,.119,.121,-.004,C),
           (1.522,.111,.107,-.014,mix(C,'neck',.25)),(1.537,.104,.102,-.014,mix(C,'neck',.32)),
           (1.533,.098,.092,-.013,mix(C,'neck',.32)),(1.498,.068,.074,-.004,C)],
           collar,24,drape)
    for k in range(2):
        m.cord([(.113*cos(a),.12*sin(a),1.48+.012*k+.024*cos(a+.32*k)) for a in [i*pi/16 for i in range(17)]],
               .005,C,'patch' if k==0 else 'trim',6,Z)
    # Join the harness at the back, with a small webbing loop and ID stripes.
    if who in ('cairn','wick'):
        m.box((0,-.116,1.31),(.224,.046,.196),C,'pad',(.08,0,0),.31)
        m.box((0,-.139,1.338),(.196,.022,.093),C,'patch',(.06,0,0))
        for i in range(3):
            m.box((.071-i*.026,-.153,1.347),(.014,.006,.047),C,'accent',(.08,.37,0))
        for s,n in SIDES:
            m.box((s*.077,-.144,1.245),(.058,.015,.046),C,'strap')
            m.box((s*.077,-.152,1.246),(.026,.008,.009),C,'steel')
    if who=='cairn':
        for k in range(3):
            m.box((-.209-k*.021,0,1.46-k*.032),(.146-k*.015,.176-k*.014,.066),'chest',
                  'stone' if k!=1 else 'steel',(.08,-.34,0),.34)
        m.box((-.251,.089,1.445),(.057,.008,.013),C,'glow',(0,-.34,0))
    if who=='dynamo':
        for s,n in SIDES:
            m.box((s*.108,.12,1.248),(.074,.039,.052),C,'coat',(.08,-.11*s,-.22*s))
            m.box((s*.108,.139,1.266),(.076,.016,.022),C,'accent',(.08,-.11*s,-.22*s))
            m.box((s*.108,.148,1.249),(.014,.012,.026),C,'steel')
        cloth([(1.185,.17,.141,0,S),(1.219,.173,.143,0,mix(S,C,.65))],'accent')
        m.box((0,-.137,1.295),(.194,.086,.222),C,'grip')
        for s,_ in SIDES:
            m.cord([(s*.025,-.146,1.23),(s*.105,-.202,1.429),(s*.037,-.224,1.589)],.015,C,'copper')
            m.ball((s*.105,-.202,1.429),.028,C,'steel')
        m.box((0,-.222,1.583),(.339,.032,.032),C,'accent')
        m.box((0,-.226,1.603),(.247,.021,.012),C,'glow')
    if who=='kestrel':
        for s,n in SIDES:
            for k in range(7):
                a=k/6
                end=V((s*(.037+a*.321),-.23+.12*a,.604+.449*a))
                start=V((s*(.025+a*.176),-.116,1.439))
                m.loft([(start.lerp(end,t),width,.014,mix(C,'tailB',min(t*1.6,1))) for t,width in
                      [(0,.028),(.37,.045),(.77,.039),(.95,.019),(1,.003)]],
                      ['accent','coat','coat','patch','coat','coat','accent'][k],8)
                if k in (0,6):m.loft([(start.lerp(end,t)-Y*.013,.004,.004,mix(C,'tailB',min(t*1.6,1))) for t in (0,.37,.77,.95)],'trim',5)
    if who=='hollow':
        cloth([(1.292,.261,.16,-.002,C),(1.314,.267,.168,0,C),(1.389,.243,.15,0,C),
              (1.461,.212,.134,0,C),(1.521,.126,.102,0,C)],'coat',24,wrinkle)
        cloth([(1.287,.266,.166,0,C),(1.313,.273,.173,0,C)],'accent',24)
        for k in range(3):
            pts=[(.22*cos(a),.17*sin(a),1.466-.082*sin(a)-k*.018) for a in [pi*i/12 for i in range(13)]]
            m.cord(pts,.008,C,'brass' if k==1 else 'trim',6,Z)
    if who=='wick':
        m.cord([(-.075,-.122,1.17),(-.188,-.157,1.526),(-.218,-.15,1.652),(-.265,-.137,1.683),
                (-.327,-.123,1.66),(-.347,-.115,1.606),(-.33,-.115,1.58)],.012,C,'brass',8)
        m.cord([(-.333,-.115,1.594),(-.333,-.115,1.51)],.009,C,'brass')
        m.loft([((-.333,-.115,z),r,r,C) for z,r in [(1.397,.034),(1.48,.049),(1.524,.019)]],'glow',8)
        for z,r in [(1.398,.04),(1.506,.052)]:
            m.loft([((-.333,-.115,z+d),r-t,r-t,C) for d,t in [(-.015,0),(.012,.008)]],'brass',8)
        for i in range(5):
            a=tau*i/5
            m.cord([(-.333+r*cos(a),-.115+r*sin(a),z) for z,r in [(1.4,.035),(1.492,.05)]],.004,C,'ink',4)
        for i in range(3):
            for s,_ in SIDES:
                m.ball((-.09+i*.084+s*.013,.119,1.454+.019*cos(i*4)),(.018,.006,.01),C,'trim',6,3,(0,-s*.64,0))
            m.ball((-.09+i*.084,.125,1.454+.019*cos(i*4)),.006,C,'glow',6,3)
