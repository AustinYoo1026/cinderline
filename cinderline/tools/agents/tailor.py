"""Cut patterns and fittings, +Y faces the sights."""
from math import sin,cos,pi,tau
from mathutils import Vector as V
from surface import SIDES,X,Y,Z,mix
from patterns import MEASURE, WARDENS

C,H,S='chest','hips','spine'
def casting(m,p,axis,rows,key,bone=C,n=12):
    p=V(p)
    d=V(axis).normalized()
    m.loft([(p+d*z,r,r,bone) for z,r in rows],key,n,d.orthogonal(),d)

def badge(m,p,axis,r,key,bone=C):
    casting(m,p,axis,[(-r*.23,r*.81),(-r*.1,r),(r*.09,r),(r*.18,r*.81)],key,bone,14)

def apron(m,w,hem,key):
    # A centre vent lets each lap follow its thigh.
    if hem<.9:
        skirt(m,w,hem,key)
    m.loft([((0,y,z),r*w,.019,b) for z,y,r,b in [(1.03,.105,.131,H),(1.14,.116,.126,S),(1.25,.126,.135,C),(1.37,.127,.119,C),(1.39,.121,.102,C)]],key,12,axis=Z,power=.32)

def skirt(m,w,hem,key):
    for s,n in SIDES:
        def bend(p,t,a,i):
            u=(cos(a)+1)*.5
            p.x=s*(.005+u*w*(.196-.04*t))
            p.y=.149-.044*u*u+.01*sin(8*u+t*3)+s*sin(a)*.007
            p.z+=.055*u**4*(1-t)**3
            return p
        start=len(m.v)
        m.loft([((0,0,hem+(1.016-hem)*i/6),1,1,mix('thigh'+n,H,(i/6)**3)) for i in range(7)],key,20,axis=Z,warp=bend,panel=True)
        for k in (10,1):
            m.loft([(m.v[i],.004,.004,m.w[i]) for i in range(start+k,start+140,20)],'accent',5)
def uniform(m,j,who,w,cloth):
    cut,hem,neck,sleeve,boot=MEASURE[who][17:]
    cloth([(1.433,.12,.114,0,C),(1.467,.112,.106,0,C),(1.49,.089,.091,0,C),(1.504,.069,.075,0,C)],'pad')
    cloth([(1.479,.104,.102,0,C),(1.49,.097,.098,0,C)],'accent')
    for s,n in SIDES:
        x=s*.11*w
        m.strip([(x*.4,-.119,1.05),(x*.7,-.121,1.27),(x,-.105,1.392),(x,-.067,1.455),
                 (x,0,1.482),(x,.08,1.45),(x,.124,1.378),(x,.137,1.338)],.043,.012,C,'pad')
        m.box((x,.139,1.36),(.047,.018,.042),C,'brass',(-.14,0,0))
        m.box((x,.148,1.359),(.034,.008,.021),C,'strap')
    if cut=='apron':apron(m,w,hem,'pad')
    if who!='pane':outfit(m,j,who,w,cloth)
    if who=='pane':
        # Uneven laminated scales held by the bib, one jauntily replaced.
        for s,_ in SIDES:
            for k in range(3):
                z=1.31-k*.079
                y=.15-k*.007
                normal=V((s*.18,1,0)).normalized()
                q=V((s*.062,y,z))
                m.box(q,(.117,.019,.082),C,'glass',(-.16,.14*s,-.18*s),.29)
                m.box(q+normal*.01,(.101,.01,.067),C,'accent',(-.16,.14*s,-.18*s))
                m.box(q+normal*.016+Z*.012,(.067,.003,.006),C,'glow',(0,.47*s,-.18*s))
        q=V((-.162,.083,.979))
        d=V((-.78,.65,0))
        casting(m,q,d,[(0,.032),(.037,.079),(.047,.081),(.052,.052),(.072,.029)],'grip',H,18)
        badge(m,q+d*.07,d,.036,'accent',H)
        m.strip([q+d*.083+Z*h for h in (-.059,.059)],.025,.019,H,'steel',side=d)
        for s,_ in SIDES:
            x=s*.098
            m.strip([(x,-.122,1.42),(x,-.141,1.32),(x,-.137,1.16)],.027,.013,C,'strap')
        m.box((0,-.133,1.28),(.219,.043,.204),C,'pad',bevel=.3)
        for i in range(3):
            m.box((-.023+i*.025,-.152-i*.014,1.34-i*.03),(.18,.016,.218),C,'glass' if i!=1 else 'accent',(0,.18,0))
        m.strip([(-.113,-.144,1.2),(-.074,-.197,1.23),(.072,-.196,1.34),(.124,-.142,1.36)],.043,.011,C,'pad',Z)

def hoop(m,p,r,key,d=.008,b=C,up=Z,side=X,start=0,end=tau,count=20):
    m.cord([V(p)+r*(up*cos(a)+side*sin(a)) for a in [start+(end-start)*k/count for k in range(count+1)]],d,b,key,6,up.cross(side).normalized())

def cloak(m,w,hem,key):
    def sweep(p,t,a,i):
        u=cos(a)
        p.x=u*(w*.228+.089*(1-t))
        p.y=-.133-.135*(1-t)+.045*u*u+.013*sin(u*13+t*2)+.007*sin(a)
        p.z+=(1-t)**2*(.092*u*u+.036*u)
        return p
    start=len(m.v)
    m.loft([((0,0,hem+t*(1.453-hem)),1,1,mix('tailB',C,t*t)) for t in [0,.07,.19,.39,.57,.75,.94,1]],key,48,axis=Z,warp=sweep,panel=True)
    for k in [0,24,27,45]:
        m.loft([(m.v[i],.006,.006,m.w[i]) for i in range(start+k,start+384,48)],'accent',5)
    return start

def chain(m,path,b=C):
    # Oblong interlocked links along a polyline.
    for a,z in zip(path,path[1:]):
        a,z=V(a),V(z)
        steps=max(1,round((z-a).length/.024))
        for k in range(steps):
            up=(z-a)/(2*steps)
            side=up.orthogonal().normalized()*.009 if k%2 else up.cross(Y).normalized()*.01
            hoop(m,a.lerp(z,(k+.5)/steps),1,'brass',.0037,b,up*1.28,side,count=8)

def outfit(m,j,who,w,cloth):
    cut,hem,neck,sleeve,boot=MEASURE[who][17:]
    if neck=='wrap':
        cloth([(1.414,.149,.129,0,C),(1.455,.141,.131,0,C),(1.47,.121,.12,0,C),(1.493,.128,.119,0,C),(1.532,.108,.106,-.013,C),(1.523,.067,.076,0,C)],'accent',22,
              lambda v,t,a,i:v+Z*(.016*sin(a*2+i*.8)-.013*sin(a)))
    if neck in ('high','lapel'):
        hi=.113 if neck=='high' else .052
        cloth([(1.43,.117,.1,0,C),(1.46,.127,.126,0,C),(1.49+hi,.145,.138,-.012,C),(1.49+hi,.131,.126,-.012,C),(1.465,.078,.074,0,C)],'accent',24,
            lambda v,t,a,i:v-Z*((hi+.048)*max(0,sin(a))*(1 if i in (2,3) else 0)))
        for s,_ in SIDES:
            m.loft([((x*s,y,z),r,.011,C) for x,y,z,r in [(.01,.142,1.24,.009),(.068,.134,1.376,.037),(.092,.103,1.435,.03),(.092,.048,1.468,.012)]],'patch',8,power=.4)
    if cut in ('coat','tails','long'):
        from wardrobe import tails
        tails(m,who,w)
    if cut=='cape':chart=cloak(m,w,hem,'felt' if who=='lull' else 'coat')
    if cut=='bib':apron(m,w,.842 if who=='tamp' else 1,'coat')
    if cut=='vest':
        cloth([(1.035,.157,.123,0,H),(1.093,.165,.124,0,S),(1.2,.177,.137,0,S),(1.335,.202,.156,0,C),(1.415,.184,.123,0,C)],'pad' if who=='stoker' else 'coat',22)
    if who=='stoker':
        for s,_ in SIDES:
            m.strip([(s*.097,-.13,1.11),(s*.117,-.136,1.3),(s*.11,-.111,1.398)],.052,.013,C,'coat')
            m.strip([(s*.027,.126,1.056),(s*.03,.147,1.267),(s*.068,.154,1.375),(s*.11,.103,1.428)],.024,.012,C,'accent')
        # Boiler shovel strapped across the spine, pressed blade and D-grip.
        d=V((.49,0,.872))
        q=V((0,-.184,1.297))
        m.cord([q-d*.31,q+d*.34],.019,C,'grain',10)
        m.loft([(q+d*t,a,b,C) for t,a,b in [(.185,.023,.026),(.221,.061,.021),(.235,.094,.022),(.38,.101,.026),(.409,.084,.008)]],'steel',12,axis=d,power=.46)
        m.cord([q+d*.21-Y*.024,q+d*.337-Y*.026],.009,C,'ink')
        hoop(m,q-d*.364,.064,'copper',.013,up=d)
        for t in (-.144,.06):
            m.box(q+d*t+Y*.026,(.117,.095,.052),C,'coat',(0,.5,0))
            m.box(q+d*t-Y*.024,(.073,.011,.026),C,'accent',(0,.5,0))
    if who=='tamp':
        m.strip([(-.14,.09,1.075),(-.054,.147,1.205),(.047,.153,1.344),(.113,.114,1.44)],.09,.02,C,'strap')
        d=V((.8,0,-.6))
        for i in range(6):
            p=V((-.118+i*.044,.17-.005*(i-2.5)**2,1.119+.056*i))
            casting(m,p,d,[(-.068,.016),(-.061,.025),(.062,.025),(.068,.017)],'accent',C,9)
            casting(m,p,d,[(-.026,.027),(.026,.027)],'pad',C,9)
            badge(m,p+d*.068,d,.017,'glow')
        for s,n in SIDES:
            m.ball((j['shin'+n][0].x,.07,.48),(.069,.043,.091),'shin'+n,'accent',10,6)
            m.box((j['shin'+n][0].x,.106,.48),(.087,.028,.08),'shin'+n,'grip',bevel=.37)
        m.box((0,-.143,1.237),(.27,.092,.214),C,'pad',bevel=.31)
        for i in range(3):
            m.strip([(-.139,-.152,1.18+i*.052),(-.072,-.194,1.18+i*.052),(.078,-.194,1.18+i*.052),(.137,-.154,1.18+i*.052)],.021,.01,C,'accent',Z)
    if who=='tithe':
        p=V((.18,-.109,.93))
        for y,key in [(.014,'pad'),(-.013,'bone'),(-.039,'pad')]:
            m.box(p+V((0,y,0)),(.165,.028,.222),H,key,(0,.2,.25))
        m.box(p+V((-.065,-.046,.012)),(.028,.017,.211),H,'brass',(0,.2,.25))
        badge(m,p-Y*.06,-Y,.03,'wax',H)
        chain(m,[(.104,.11,1.02),(.213,.086,.903),(.243,-.005,.878),(.212,-.117,1.013)],H)
        for i in range(4):badge(m,(0,.132+.004*i,1.114+i*.045),Y,.012,'brass')
    if who=='glint':
        for s,_ in SIDES:
            m.strip([(s*.12,-.111,1.41),(s*.14,-.054,1.465),(s*.115,.068,1.47),(s*.05,.15,1.31)],.067,.025,C,'accent')
        for y,r,key in [(.145,.094,'pad'),(.163,.08,'brass'),(.178,.063,'glass'),(.187,.042,'glow')]:
            badge(m,(0,y,1.293),Y,r,key)
        hoop(m,(0,.2,1.293),.049,'accent',.006)
    if who=='ditto':
        for i in range(-3,4):
            x=i*.038
            for s,_ in SIDES:
                m.strip([(x*.8,s*(.126-x*x*2),1.046),(x*.86,s*(.141-x*x*2.15),1.204),(x,s*(.16-x*x*2.18),1.335),(x,s*(.124-x*x*2.12),1.412)],.012,.009,C,'accent')
        for s,_ in SIDES:
            m.loft([((x*s,.145,1.433),h,.017,C) for x,h in [(0,.012),(.049,.034),(.061,.03)]],'accent',8,Z)
        badge(m,(0,.161,1.433),Y,.019,'brass')
    if who=='orrery':
        # Ecliptic and inclined orbit share a pivot on the cloak yoke.
        p=V((0,-.207,1.365))
        badge(m,p+Y*.052,-Y,.114,'pad')
        for i in (-1,1):
            side=V((.304,0,i*.083))
            up=V((0,.027,.155+i*.036))
            for sign in [-1,1]:
                m.cord([p+Y*.038,p+side*(.45*sign)+up*.31,p+side*.81*sign+up*.584],.01,C,'pad')
            hoop(m,p,1,'brass',.011,up=up,side=side,count=32)
            for t in (.37,2.11,4.9):
                m.ball(p+side*sin(t)+up*cos(t),.024,C,'glow' if t==.37 else 'accent')
        for i in range(6):
            m.loft([(m.v[j]-Y*.009,.004,.004,m.w[j]) for j in [chart+48*r+(k+12)%48 for r,k in
                       [(1,31+i),(2,36+i),(3,32+i),(4,37+i),(5,34+i)]]],'brass',5)
        for r,k in [(1,31),(2,36),(3,32),(4,37),(5,34),(2,41),(4,42)]:
            j=chart+48*r+(k+12)%48
            m.ball(m.v[j]-Y*.015,.012,m.w[j],'glow')
        for s,_ in SIDES:
            m.strip([(s*.12,.107,1.397),(s*.086,.147,1.29),(0,.15,1.161)],.044,.017,C,'accent')
        badge(m,(0,.159,1.17),Y,.038,'brass')
        badge(m,(0,.166,1.17),Y,.023,'glow')
    if who=='foreman':
        for i in range(2):
            z=1.134+.075*i
            cloth([(z,.171+i*.008,.126+i*.007,0,S),(z+.048,.173+i*.009,.131+i*.008,0,S)],'accent')
            cloth([(z+.017,.174+i*.008,.13+i*.007,0,S),(z+.03,.175+i*.009,.134+i*.008,0,S)],'bone')
        p=V((-.111,.13,1.332))
        m.box(p,(.097,.066,.145),C,'grip',bevel=.22)
        m.cord([p+Z*.06,p+V((-.023,0,.172))],.008,C,'ink')
        for i in range(5):m.box(p+Y*.035+Z*(.04-.016*i),(.061,.009,.007),C,'glow' if i==0 else 'steel')
        d=V((.45,0,.893))
        for i in range(3):
            q=V((-.074+.069*i,-.18,1.24-.034*i))
            casting(m,q,d,[(-.31,.036),(.31+.053*i,.036)],'bone')
            casting(m,q,d,[(.298+.053*i,.037),(.304+.053*i,.037)],'steel')
            badge(m,q+d*(.31+.053*i),d,.02,'grain')
        for i in (-1,1):
            m.box(V((0,-.171,1.21))+d*i*.128,(.279,.126,.048),C,'pad',(0,.47,0))
    if who=='sluice':
        p=V((0,-.235,1.301))
        casting(m,p,Y,[(-.029,.048),(.048,.072),(.068,.129),(.131,.124)],'steel')
        hoop(m,p,.226,'brass',.024,count=28)
        for i in range(6):
            d=V((cos(i*pi/3),0,sin(i*pi/3)))
            casting(m,p,d,[(.019,.025),(.129,.014),(.224,.023)],'brass',n=7)
            badge(m,p+d*.224-Y*.017,-Y,.016,'accent')
        badge(m,p-Y*.034,-Y,.044,'accent')
        for s,_ in SIDES:
            m.strip([(s*.104,.133,1.36),(s*.09,.151,1.22),(s*.084,.117,1.046)],.041,.014,C,'strap')
            badge(m,(s*.105,.141,1.34),Y,.017,'brass')
    if who=='busker':
        p=V((0,-.161,1.25))
        m.box(p,(.295,.111,.279),C,'pad',bevel=.24)
        for r,d,key in [(.119,.055,'brass'),(.103,.067,'ink'),(.082,.076,'grip'),(.045,.088,'accent'),(.027,.094,'glow')]:
            badge(m,p-Y*d,-Y,r,key)
        for s,_ in SIDES:
            m.strip([(s*.127,-.181,1.357),(s*.125,-.107,1.425),(s*.122,0,1.486),(s*.102,.119,1.411),(s*.087,.159,1.279),(s*.14,.089,1.092)],.054,.024,C,'accent')
            for k in range(4):
                m.box((s*(.086+.012*k),.166-.013*k,1.279-.041*k),(.058,.015,.018),C,'pad',(.29,s*.22,0))
            m.box((s*.177,0,.842),(.028,.097,.11),H,'accent',(0,.13*s,0))
    if who=='tannin':
        # A small coopered vat on harness straps, with a hide rolled under it.
        p=V((0,-.215,1.29))
        casting(m,p,Z,[(-.17,.092),(-.165,.104),(-.08,.121),(0,.127),(.08,.121),(.165,.104),(.17,.092)],'grain',n=18)
        for h,r in [(-.135,.112),(-.05,.126),(.05,.126),(.135,.112)]:
            casting(m,p+Z*h,Z,[(-.011,r),(-.008,r+.007),(.008,r+.007),(.011,r)],'brass',n=18)
        badge(m,p-Y*.128,-Y,.026,'glow')
        m.strip([(-.2,-.178,1.075),(-.07,-.215,1.064),(.07,-.215,1.064),(.2,-.178,1.075)],.085,.06,C,'accent')
        for s,_ in SIDES:
            m.strip([(s*.103,.144,1.391),(s*.088,.158,1.248),(s*.08,.132,1.063)],.04,.015,C,'strap')
            badge(m,(s*.1,.152,1.35),Y,.016,'brass')
    if cut=='braces':
        for s,_ in SIDES:
            m.strip([(s*.11,.137,1.365),(s*.091,.134,1.266),(s*.08,.118,1.155),(s*.09,.102,1.026)],.052,.026,C,'pad')
            m.box((s*.083,.136,1.224),(.06,.02,.042),C,'accent',(.06,0,.17))
            m.strip([(s*.113,-.116,1.424),(s*.08,-.127,1.326),(-s*.078,-.121,1.05)],.038,.016,C,'accent')
    if who=='maul':
        cloth([(1.03,.174,.124,0,H),(1.097,.178,.13,0,S),(1.148,.161,.123,0,S)],'grain')
        m.box((0,-.129,1.238),(.181,.066,.191),C,'pad',bevel=.35)
        for k in range(4):
            m.box((0,-.167,1.184+k*.032),(.115+k*.012,.016,.018),C,'accent' if k==2 else 'steel',(0,.18,0))
    if who=='lull':
        # Adjustable reading lamp high on the left harness.
        p=V((-.242,-.17,1.537))
        badge(m,(-.074,-.156,1.212),-Y,.052,'accent')
        m.cord([(-.074,-.129,1.212),(-.176,-.174,1.323),(-.088,-.188,1.564),(-.174,-.181,1.617),p+Z*.047],.013,C,'steel',9)
        for x,y,z in [(-.176,-.174,1.323),(-.088,-.188,1.564)]:
            badge(m,(x,y,z),-Y,.028,'accent')
        casting(m,p,Z,[(-.009,.087),(.012,.085),(.078,.034),(.083,.018)],'accent',n=16)
        m.ball(p-Z*.017,(.054,.054,.036),C,'glow',12,5)
        for s,_ in SIDES:
            m.loft([((x*s,y,z),a,.018,C) for x,y,z,a in [(.02,.143,1.294,.016),(.096,.12,1.38,.067),(.155,.056,1.432,.057),(.148,-.07,1.448,.063),(.129,-.138,1.397,.059)]],'felt',10,power=.5)
        badge(m,(0,.161,1.305),Y,.029,'accent')
    if who=='burrow':
        for s,_ in SIDES:
            p=V((s*.131,-.201,1.207+s*.04))
            casting(m,p,Z,[(-.145,.078),(-.102,.092),(.157,.114),(.169,.11)],'grain')
            for i in range(6):
                h=-.122+.054*i
                hoop(m,p+Z*h,.09+.005*i,'pad' if i%2 else 'accent',.009,up=Y,side=X,count=14)
            for i in range(9):
                d=X*sin(i*tau/9)+Y*cos(i*tau/9)
                m.cord([p-Z*.135+d*.086,p+Z*.156+d*.118],.006,C,'bone',5)
            hoop(m,p+Z*.151,.102,'pad',.009,start=-pi/2,end=pi/2,count=10)
            m.strip([(s*.128,-.114,1.15),(s*.14,-.301,1.069+s*.04),(s*.149,-.318,1.228+s*.04),(s*.14,-.114,1.31)],.033,.015,C,'strap')
    if who=='breaker':
        cloth([(1.177,.169,.134,0,S),(1.276,.2,.151,0,C),(1.39,.211,.14,0,C),(1.456,.154,.102,0,C)],'pad')
        for s,_ in SIDES:
            m.strip([(s*.126,.111,1.401),(s*.094,.149,1.308),(s*.041,.151,1.205)],.038,.02,C,'accent')
        casting(m,(0,-.179,1.137),X,[(-.204,.051),(-.188,.08),(.186,.08),(.204,.059)],'pad')
        for s,_ in SIDES:
            casting(m,(s*.138,-.179,1.137),X,[(-.023,.084),(.023,.084)],'accent')
        for i in range(3):
            hoop(m,(0,-.175-.028*i,1.372),.156,'accent' if i!=1 else 'ink',.015,count=22)
        for s,_ in SIDES:
            m.strip([(s*.092,-.097,1.391),(s*.096,-.177,1.526),(s*.097,-.241,1.523),(s*.09,-.248,1.43)],.048,.014,C,'strap')
    if who in ('bramble','semaphore'):
        m.cord([(-.104,.123,1.386),(-.042,.155,1.252),(.031,.159,1.199),(.096,.121,1.38)],.004,C,'brass')
        casting(m,(.026,.16,1.182),Z,[(-.034,.016),(.009,.017),(.018,.009)],'brass')
        badge(m,(.026,.176,1.163),Y,.009,'ink')
    if who=='bramble':
        for i in range(12):
            a=i*tau/12
            x,y=cos(a),sin(a)
            m.loft([((x*r,y*r*.79,z),h,.015,C) for r,z,h in [(.068,1.474,.018),(.15,1.431,.059),(.197,1.367,.051),(.188,1.27+.053*sin(i*7),.004)]],
                   'patch' if i%3 else 'coat',7,V((-y,x,0)))
        for i in range(6):
            a=i*.94
            d=V((sin(a),cos(a),0))
            p=V((.191*w*sin(a),.143*cos(a),.966))
            casting(m,p,Z,[(-.072,.021),(-.05,.055),(.012,.052),(.044,.028),(.057,.034)],'grain',H,9)
            casting(m,p+Z*.036,Z,[(-.01,.039),(.009,.038)],'accent',H,9)
            m.ball(p+d*.048,(.013,.013,.019),H,'patch')
    if who=='fathom':
        for s,_ in SIDES:
            for k in range(4):
                badge(m,(s*.061,.12+.006*k,1.113+k*.082),Y,.015,'brass')
        p=V((.038,-.183,1.317))
        badge(m,p+Y*.048,-Y,.119,'pad')
        for k in range(5):hoop(m,p-Y*.011*k,.144-.008*k,'bone' if k%2 else 'grain',.011,count=18)
        m.cord([p+Z*.142,(.204,-.165,1.318),(.181,-.185,1.044),(.176,-.185,.923)],.009,C,'grain')
        casting(m,(.176,-.185,.921),Z,[(-.076,.013),(-.027,.042),(.016,.023)],'accent')
        m.strip([(.033,-.11,1.371),(.036,-.166,1.485),(.035,-.231,1.476),(.032,-.233,1.385)],.041,.015,C,'strap')
    if who=='semaphore':
        for s,_ in SIDES:
            d=V((s*.365,0,.932))
            p=V((0,-.19-s*.016,1.226))
            m.cord([p-d*.238,p+d*.526],.012,C,'grain',9)
            m.ball(p+d*.526,.022,C,'brass')
            m.loft([(p+d*h+X*s*r-Y*(.028*sin(31*h)),r+.008,.012,C) for h,r in [(.198,.012),(.286,.058),(.361,.083),(.462,.067),(.504,.076)]],
                   'wax' if s==1 else 'accent',10,X,d,power=.32)
        m.box((0,-.148,1.217),(.23,.147,.112),C,'pad',bevel=.23)
        m.box((0,-.224,1.217),(.16,.018,.038),C,'accent')
    if who in WARDENS:
        guard(m,j,who,w,cloth)

def guard(m,j,who,w,cloth):
    # The cuirass is a set of graded, overlapping leather or enamel courses.
    if who not in ('farrier','tinker'):
        for i in range(3):
            z=1.062+i*.077
            a=.154+i*.008
            b=.122+i*.006
            bone=mix(S,C,i*.28)
            cloth([(z,a,b,0,bone),(z+.014,a+.012,b+.011,0,bone),
                   (z+.069,a+.013,b+.01,0,bone),(z+.09,a,b+.005,0,bone)],'pad' if i==0 else 'coat',20,
                  lambda v,t,a,k:v-Z*.014*sin(a+.35))
        cloth([(1.281,.184,.144,0,C),(1.315,.205,.16,0,C),(1.392,.2,.151,0,C),(1.444,.167,.108,0,C)],'coat')
        for s,_ in SIDES:
            m.strip([(s*.144,-.087,1.428),(s*.139,-.138,1.348),(s*.059,-.158,1.265),(s*.047,-.14,1.123)],.062,.018,C,'pad')
    if who=='porter':
        for s,_ in SIDES:
            m.strip([(s*.116,.13,1.392),(s*.09,.15,1.311),(s*.089,.127,1.194),(s*.071,.117,1.055)],.013,.013,C,'accent')
            for i in range(5):
                badge(m,(s*(.064+i*.006),.127+i*.007,1.099+i*.071),Y,.019,'brass')
            # Braided shoulder boards and hotel tassels.
            m.box((s*.191,0,1.503),(.125,.175,.029),C,'accent',(0,.17*s,0),.32)
            for i in range(5):
                y=(i-2)*.028
                m.cord([(s*.212,y,1.509),(s*.259,y,1.486),(s*.275,y,1.431)],.007,C,'brass')
        badge(m,(0,-.162,1.303),-Y,.075,'brass')
        badge(m,(0,-.178,1.303),-Y,.057,'pad')
        for i in range(3):
            m.box((.024-i*.024,-.19,1.303),(.012,.011,.05),C,'accent',(0,.16,0))
    if who=='tumbler':
        for s,n in SIDES:
            # Hang each bunch outside the thigh. A short leather loop bends
            # at the belt so the keys lift with the forward knee.
            p=V((s*.224,.09,.926))
            tangent=V((.62,-s*.785,0))
            normal=V((s*.785,.62,0))
            b=mix(H,'thigh'+n,.81)
            m.loft([(v,.025,.011,bone) for v,bone in [
                    (V((s*.154,.064,1.025)),H),(V((s*.195,.09,1.029)),mix(H,'thigh'+n,.38)),
                    (p+Z*.055,b)]],'pad',8,tangent,power=.35)
            hoop(m,p,.06,'brass',.009,b,side=tangent)
            for k in range(4):
                angle=(k-1.5)*.32
                d=tangent*sin(angle)-Z*cos(angle)
                q=p+d*.073+normal*((k%2)*.012)
                hoop(m,q,.022,'accent',.005,b,side=tangent,count=10)
                d=tangent*sin(angle*.52)+normal*.18-Z*cos(angle*.52)
                m.cord([q+d*.018,q+d*(.109+.016*(k%3))],.01,b,'brass',7)
                m.box(q+d*.109+tangent*.016,(.04,.016,.029),b,'brass',(0,-angle*.55,-s*.9))
        m.strip([(-.133,.113,1.389),(-.061,.165,1.301),(.089,.138,1.147),(.172,.077,1.062)],.068,.022,C,'pad')
        for i in range(3):badge(m,(-.077+.05*i,.172,1.32-.058*i),Y,.018,'accent')
        m.box((0,-.158,1.25),(.202,.068,.206),C,'pad',bevel=.32)
        hoop(m,(0,-.2,1.28),.044,'brass')
        m.strip([(0,-.2,1.234),(0,-.2,1.172)],.036,.011,C,'brass')
    if who=='trawl':
        # Diamond mesh, draped over a waterproof backing away from the stock.
        def net(u,t):
            return V((-.04-.225*u-.014*sin(t*pi),-.128-.056*sin(t*pi)+.026*u,1.489-.478*t-.041*u))
        m.loft([(net(.5,k/5),.113,.021,C) for k in range(6)],'pad',10,X,power=.36)
        for s in (-1,1):
            for i in range(-6,7):
                path=[]
                for k in range(13):
                    u=i*.25+s*k*.125
                    if 0<=u<=1:path.append(net(u,k/12)-Y*.021)
                if len(path)>1:m.cord(path,.005,C,'bone',5)
        for i in range(5):
            m.ball(net(.95,.1+i*.203)-Y*.018,(.037,.031,.041),C,'grain' if i%2 else 'accent')
        m.strip([(-.151,.102,1.41),(-.146,.031,1.496),(-.141,-.055,1.509),(-.153,-.136,1.433)],.087,.026,C,'accent')
    if who=='tinker':
        m.box((0,.142,1.213),(.232,.059,.134),C,'pad',bevel=.24)
        for i in range(3):
            p=V((-.075+.075*i,.171,1.25))
            m.cord([p+V((.024*cos(t),.024*sin(t),.005*t)) for t in [k*.65 for k in range(37)]],.005,C,'steel',5)
            m.ball(p+Z*.116,.016,C,'glow')
        m.box((0,-.153,1.242),(.263,.095,.252),C,'accent',bevel=.28)
        casting(m,(0,-.199,1.263),-Y,[(0,.061),(.031,.067),(.046,.03),(.092,.029)],'brass')
        for s,_ in SIDES:
            hoop(m,(s*.069,-.291,1.263),.069,'brass',.016,count=16)
    if who=='balm':
        p=V((-.212,-.012,.913))
        m.strip([(.126,.112,1.44),(.056,.167,1.337),(-.082,.146,1.173),(-.171,.091,1.056),(-.193,.036,.991)],.055,.026,C,'pad')
        m.box(p,(.115,.277,.216),H,'pad',bevel=.27)
        m.box(p-X*.05+Z*.014,(.034,.259,.146),H,'accent',bevel=.23)
        for i in range(4):
            q=p+Y*(.058*(i-1.5))+Z*.082
            casting(m,q,Z,[(-.008,.018),(.056,.024),(.073,.013),(.098,.012)],'glass' if i%2 else 'glow',H)
            casting(m,q+Z*.096,Z,[(-.004,.016),(.015,.016)],'brass',H)
        for s,_ in SIDES:
            m.loft([((x*s,-.157,1.28+z),r,.015,C) for x,z,r in [(0,-.02,.005),(.044,.016,.04),(.066,.057,.003)]],'accent',7,Z)
    if who=='bailiff':
        path=[(.135*cos(a),.106+.067*sin(a),1.422-.227*sin(a)) for a in [i*pi/12 for i in range(13)]]
        chain(m,path)
        badge(m,(0,.166,1.17),Y,.062,'brass')
        badge(m,(0,.178,1.17),Y,.045,'wax')
        p=V((-.194,-.137,.843))
        m.box((-.186,-.114,.979),(.081,.086,.08),H,'strap',(-.16,.14,0))
        d=V((.16,.32,1))
        casting(m,p,d,[(-.304,.022),(-.284,.032),(.107,.034),(.134,.044),(.142,.028),(.252,.023),(.263,.031)],'grip',H)
        casting(m,p,d,[(.083,.039),(.124,.04)],'brass',H)
        m.box((0,-.156,1.317),(.273,.045,.166),C,'pad',bevel=.32)
        for i in range(3):
            m.box((0,-.179,1.284+i*.035),(.183-.029*i,.015,.016),C,'accent')
    if who=='farrier':
        for s,_ in SIDES:
            d=V((s*.32,0,.947))
            p=V((0,-.17+s*.016,1.244))
            m.cord([p-d*.347,p+d*.191,p+d*.267-X*s*.046,p+Z*.294],.018,C,'steel',8)
            casting(m,p,d,[(-.363,.016),(-.349,.026),(-.158,.024)],'pad')
            q=V((s*.211,.015,1.462))
            hoop(m,q,.091,'steel',.021,up=X*s,side=Y,start=-2.21,end=2.21,count=16)
            for a in (-1.73,-.9,0,.9,1.73):
                m.ball(q+.091*(X*(s*cos(a))+Y*sin(a))+Z*.018,.009,C,'ink')
        m.box((0,-.126,1.237),(.206,.098,.143),C,'pad',bevel=.24)
        badge(m,(0,-.195,1.244),-Y,.042,'brass')
        badge(m,(0,-.207,1.244),-Y,.025,'glow')
