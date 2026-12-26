"""Hand pattern. +Y points down the metacarpals, +Z towards the thumb."""
from math import sin, cos, pi, tau
from mathutils import Vector as V
from surface import SIDES, X, Y, Z, mix

def fingers(s):
    for i in range(4):
        z=.032-.021*i
        start=.077-.003*(i-1)**2
        if i==0 and s>0:
            yield [(.002,.065,z),(-.004,.091,z+.006),(-.011,.108,z+.008),(-.025,.116,z+.006),(-.037,.116,z+.003)]
        else:
            l=.006*abs(i-1)
            yield [(0,start,z),(-.006,start+.018,z),(-.024,.103-l,z),(-.048,.1-l,z),(-.061,.078-l,z)]
    if s<0:
        yield [(-.009,.013,.018),(-.022,.027,.024),(-.032,.045,.028),(-.036,.071,.029),(-.037,.093,.029)]
    else:
        yield [(-.009,.013,.018),(-.033,.022,.032),(-.051,.032,.039),(-.059,.05,.041),(-.059,.072,.039)]

def arms(m,j,who):
    from patterns import MEASURE, WARDENS
    sleeve=MEASURE[who][-2] if who in MEASURE else 'coat'
    fp=m.first
    for s,n in SIDES:
        arm,fore,hand=['%s%s'%(k,n) for k in ('arm','fore','hand')]
        sh,el,wr=[j[k][0] for k in (arm,fore,hand)]
        def at(x,y,z):return wr+V((s*x,y,z))
        if not fp:
            # Gather the shoulder seam into the chest and overlap the elbow pad.
            def gather(v,t,a,i):
                v.y+=.009*sin(a*2+i*.7)*sin(t*pi)
                return v
            m.loft([(sh+Y*d,r,r*1.08,mix('chest',arm,k)) for d,r,k in [
                (-.047,.018,.65),(-.042,.042,.72),(-.028,.063,.85),(.025,.073,1),(.089,.066,1),(.11,.062,1),
                (.144,.061,1),(.19,.056,1),(.232,.05,1),(.246,.056,1),(.26,.049,1),(.28,.054,1),(.312,.045,1),(.347,.028,1)] if sleeve!="roll" or d>=.144],
                'skin' if sleeve=='roll' else 'coat',12,Z,Y,warp=gather)
            if sleeve=='roll':
                m.loft([(sh+Y*d,r,1.08*r,mix('chest',arm,min(1,.82+d*4))) for d,r in [(-.064,.031),(-.039,.063),(.023,.077),(.097,.071),(.15,.067),(.181,.065)]],'coat',12,Z,Y,warp=gather)
            if sleeve not in ('roll','puff') and who not in WARDENS:
                m.loft([(sh+Y*d,r,r*1.09,arm) for d,r in [(.094,.07),(.113,.069),(.125,.068)]],'accent',12,Z,Y)
            if sleeve=='roll':
                m.loft([(sh+Y*d,r,r*1.09,arm) for d,r in [(.14,.063),(.155,.069),(.172,.068),(.18,.071),(.201,.064),(.208,.059)]],'patch',12,Z,Y,warp=gather)
            m.ball(el,(.05,.051,.05),fore,'skin' if sleeve=='roll' else 'grip',10,5)
        def cuff(pattern,key,count=None,warp=None):
            m.loft([(wr-Y*d,r,r*1.065,fore) for d,r in pattern],key,count or (20 if fp else 10),Z,Y,warp=warp)
        def crumple(v,t,a,i):
            v.y+=.006*sin(3*a+i*.7)*sin(pi*t)
            v.z+=.0025*sin(5*a+i*.64)*sin(pi*t)
            return v
        cuff([(.685,.046),(.55,.059),(.411,.056),(.36,.054),(.315,.05),(.302,.055),(.289,.052)]*(1 if fp else 0)+
             [(.286,.046),(.264,.05),(.25,.047),(.23,.05),(.19,.045),(.16,.043),(.086,.035),(.023,.029),(-.01,.026)],'skin' if sleeve=='roll' else 'coat',warp=crumple)

        cuff([(.236,.053),(.23,.055),(.209,.053),(.11,.042),(.05,.035),(.036,.032)],'pad')
        if sleeve=='puff' and not fp and who not in WARDENS:
            m.loft([(sh+Y*d,r,r*1.12,arm) for d,r in [(-.04,.045),(.01,.084),(.078,.088),(.127,.079),(.153,.068)]],'patch',14,Z,Y,warp=gather)
        if sleeve in ('slick','silk','puff'):
            for i in range(3 if sleeve=='silk' else 2):
                r=.052-i*.0024
                d=.187-i*.027
                cuff([(d+.012,r-.005),(d+.007,r),(d-.006,r),(d-.012,r-.004)],'brass' if sleeve=='silk' else 'accent')
        if who=='pane':
            for i in range(3):
                m.box(at(.045-i*.002,-.191+.03*i,.014),(.014,.027,.056),fore,'glass' if i!=1 else 'accent',(0,s*.27,0))
        for d,r,key in [(.224,.057,'strap'),(.076,.041,'accent'),(.046,.039,'strap')]:
            cuff([(d+.009,r-.002),(d+.006,r),(d-.006,r-.001),(d-.009,r-.003)],key)
        if who in WARDENS:
            if not fp:
                breadth=1.14 if who in ('bailiff','farrier','trawl') else 1
                for k in range(2):
                    m.loft([(sh+Y*(d+k*.066),r*breadth,r*breadth*1.09,arm)
                            for d,r in [(-.043,.051),(-.024,.082),(.032,.089),(.073,.086),(.084,.079)]],
                           'pad' if k else 'coat',12,Z,Y,power=.79)
                m.loft([(sh+Y*d,.094*breadth,.101*breadth,arm) for d in (.113,.134)],'accent',12,Z,Y,power=.74)
            for k in range(3):
                d=.193-.043*k
                r=.06-k*.005
                cuff([(d+.02,r-.007),(d+.013,r),(d-.013,r-.002),(d-.021,r-.007)],'pad' if k!=1 else 'accent')
        if who=='maul' and s<0:
            cuff([(.261,.05),(.236,.083),(.189,.092),(.092,.081),(.057,.066),(.041,.052)],'pad',14)
            for i in range(4):
                d=.218-i*.043
                r=.096-i*.005
                cuff([(d+.019,r-.011),(d+.011,r),(d-.011,r),(d-.018,r-.009)],'patch' if i in (0,3) else 'accent',14)
            for k in (-1,1):
                m.strip([at(k*.066,-.235,.069),at(k*.051,-.166,.087),at(k*.041,-.064,.061)],.035,.021,fore,'steel')
        if sleeve=='wet':
            for i in range(5):
                d=.095+i*.023
                m.loft([(at(.019,-d,z),r,r,fore) for z,r in [(-.036,.009),(-.054,.007),(-.079-.016*sin(i*2),.002)]],'accent' if i%2 else 'glass',7,Z)
        if who=='dynamo':
            for k in range(6):
                d=.196-k*.018
                r=.051-k*.00165
                cuff([(d+.007,r-.003),(d+.004,r),(d-.003,r),(d-.006,r-.003)],'copper')
        if who=='hollow':
            for k in range(4):
                d=.188-k*.02
                r=.052-k*.002
                cuff([(d+.01,r-.005),(d+.006,r),(d-.005,r),(d-.01,r-.005)],'trim')
            for k in range(2):
                m.cord([at(-.031,-.085,-.018),at(-.038,-.12,-.054),at(-.02,-.176,-.087-.016*k),
                        at(.006,-.219,-.094-.02*k)],.005,fore,'trim',8 if fp else 5)
        # Reinforced dorsal plate, side rails, inset and agent-specific wrist badge.
        m.box(at(.013,-.145,.042),(.046,.132,.013),fore,'pad',(-.1,s*.25,0))
        for k in (-1,1):
            x=.012+k*.016
            m.cord([at(x,-.204,.055-x*.23),at(x,-.114,.047-x*.23),at(x-.008,-.09,.046-x*.23)],.003,fore,'accent',6)
        m.box(at(.011,-.141,.049),(.021,.049,.004),fore,'steel',(-.1,s*.25,0))
        m.box(at(.011,-.136,.052),(.006,.033,.003),fore,'glow',(-.1,s*.25,0))
        # Glove-side instruments, kept behind the articulated wrist.
        if who in ('glint','tumbler','fathom','orrery','lull','balm','tinker','breaker'):
            from tailor import badge,hoop
            p=at(.009,-.124,.052)
            badge(m,p,Z,.031,'brass' if sleeve=='silk' else 'steel',fore)
            badge(m,p+Z*.007,Z,.023,'shade',fore)
            if who in ('fathom','orrery','breaker','tinker'):
                m.box(p+Z*.013,(.004,.032,.003),fore,'glow',(0,0,s*.42))
                hoop(m,p+Z*.012,.018,'trim',.0018,fore,X,Y,count=12)
            else:
                badge(m,p+Z*.012,Z,.012,'glow',fore)
        if who in ('tamp','stoker','foreman','semaphore','bailiff','trawl','tannin','bramble'):
            for k in range(3):
                m.box(at(.004,-.178+.027*k,.055-.002*k),(.043,.014,.006),fore,'glow' if k==1 else 'accent',(-.08,s*.09,s*.31))
        if who=='wick':
            for k in range(3):
                m.box(at(-.019,-.151+.025*k,.041),(.023,.021,.005),fore,'patch' if k!=1 else 'accent',(-.11,-s*.5,.15))
        if who=='kestrel':
            for k in range(3):
                m.cord([at(.036,-.18+k*.028,.034),at(.042,-.171+k*.028,.009),at(.04,-.146+k*.028,-.019)],.003,fore,'trim',5)
        if who=='cairn':
            for k in range(3):
                m.ball(at(.033-k*.026,-.06,.034+(.012 if k==1 else 0)),(.012,.018,.01),fore,'stone',9,4)
        if fp:
            for k in range(4):
                m.box(at(.011,-.181+k*.006,.052-k*.0005),(.019,.003,.007),fore,'brass',(-.1,s*.25,0))
            for k in range(8):
                a=tau*k/8
                m.ball(at(.039*cos(a),-.046,.04*sin(a)),.003,fore,'rivet',8,4)
        # Flexible gasket inside the glove at the joint.
        m.loft([(wr+Y*d,r,r*1.07,mix(fore,hand,k)) for d,r,k in [
            (-.048,.033,0),(-.033,.034,.1),(-.021,.035,.23),(-.009,.035,.36),
            (.002,.034,.6),(.014,.032,.84),(.026,.026,1)]],
            'glove',18 if fp else 8,X,Y)
        if fp:
            m.loft([(wr+Y*d,r,r*1.08,mix(fore,hand,k)) for d,r,k in [
                (-.026,.035,.18),(-.023,.037,.21),(-.018,.037,.25),(-.016,.035,.28)]],'accent',16,X,Y)
        m.loft([(at(x,y,z),r,h,hand) for y,x,z,r,h in [
            (-.015,0,0,.024,.031),(.004,0,0,.026,.035),(.023,-.003,0,.026,.04),
            (.046,-.002,.001,.022,.043),(.067,.001,.001,.017,.044),(.077,0,.002,.014,.042),
            (.086,-.002,.002,.008,.034)]],'glove',20 if fp else 10,X,Y,.73)
        m.ball(at(.016,.044,.002),(.008,.03,.04),hand,'pad',14 if fp else 8,6 if fp else 4)
        m.box(at(.022,.034,.002),(.005,.021,.05),hand,'accent',(s*.15,0,0))
        if fp:
            for i in range(3):
                m.box(at(.025,.033+.002*i,.017-.013*i),(.003,.012,.005),hand,'trim',(s*.45,0,0))
            m.cord([at(.014,.012,.033),at(.015,.042,.039),at(.01,.072,.043)],.0017,hand,'trim')
        for i,curve in enumerate(fingers(s)):
            q=[at(*p) for p in curve]
            digit=f'digit{n}{i}'
            joint=f'tip{n}{i}'
            r=.0118 if i==4 else .0095 if i==3 else .0104
            path=[(q[0],1.03,mix(hand,digit,.55)),(q[1],1,digit),(q[2],1.04,mix(digit,joint,.5)),
                  (q[3],.94,joint),(q[4],.81,joint),(q[4]+(q[4]-q[3]).normalized()*.005,.47,joint)]
            if fp:
                for k in (3,2,1,0):
                    p,a,b=path[k]
                    path.insert(k+1,(p.lerp(path[k+1][0],.57),.91 if k<3 else .86,digit if k<2 else joint))
            m.loft([(p,r*a,r*a*.97,w) for p,a,w in path],'glove' if i!=4 else 'pad',12 if fp else 6,Z,power=.85)
            if who=='burrow' and i in (0,2):
                m.ball(q[4],(.011,.011,.009),joint,'skin')
            if who=='tithe':
                d=(q[1]-q[0]).normalized()
                m.loft([(q[1]+d*h,r*1.15,r*1.15,digit) for h in (-.007,.003)],'brass',10,Z,d)
                m.ball(q[1]+X*(s*.011),.004,digit,'glow',6,3)
            if who=='ditto':
                z=q[0].z-wr.z
                m.loft([(at(.023,.006,z),.0018,.0018,hand),(at(.026,.04,z),.0018,.0018,hand),(q[0]+X*(s*.02),.002,.002,digit),(q[1]+X*(s*.013),.002,.002,digit)],'glow',5,Z)
            if i<4:
                m.ball(q[0]+X*(.011*s),(.009,.014,.0098),digit,'grip',10 if fp else 6,5 if fp else 3)
                if fp:
                    m.ball(q[0]+X*(.017*s),(.0045,.01,.0075),digit,'pad',10,5)
                    m.ball(q[1]+X*(.007*s),(.005,.009,.008),digit,'grip',10,5)
                    m.cord([q[0]+V((s*.018,-.01,.006)),q[0]+V((s*.02,0,.006)),q[0]+V((s*.014,.011,.006))],.001,digit,'accent')
            if fp and i<4:
                m.ball(q[3],(.010,.01,.010),joint,'grip',10,5)
