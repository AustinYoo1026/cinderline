"""Head loft in millimetres relative to eye level. The central columns model the nose."""
import math
from math import sin, cos, pi, tau
from mathutils import Vector as V
from patterns import MEASURE
from surface import SIDES, X, Y, Z

def portrait(m,who):
    H='head'
    base=len(m.v)
    def p(x,y,z):return V((x*.001,y*.001,1.66+z*.001))
    # height, jaw/temple, front, nape, nose projection
    sections=[
        (-115,18,77,52,0),(-110,34,90,23,0),(-101,48,95,-18,0),
        (-91,55,93,-38,0),(-80,60,96,-52,0),(-70,62,97,-63,0),
        (-57,64,97,-72,0),(-47,66,96,-77,1),(-39,68,94,-81,9),
        (-34,69,93,-84,24),(-27,71,92,-88,28),(-20,73,92,-90,22),
        (-12,74,93,-93,15),(-4,74,93,-94,11),(4,75,94,-95,9),
        (12,76,98,-96,6),(21,77,100,-96,1),(34,78,99,-95,0),
        (55,77,94,-91,0),(74,72,83,-82,0),(91,59,66,-65,0),
        (105,40,44,-44,0),(112,17,20,-17,0)]
    fit=MEASURE.get(who)
    jaw=fit[7] if fit else {'wick':1.09,'kestrel':.88,'cairn':.96,'dynamo':1.01,'hollow':1.06}[who]
    def point(theta,i):
        z,a,f,b,nose=sections[i]
        a*=1+(jaw-1)*max(0,-z/110)
        # More samples near the bridge. Broader cheek plane than an ellipse.
        t=theta*(.5+.5*abs(theta)/pi)
        x=a*sin(t)
        y=(b+f)/2+(f-b)/2*cos(t)
        if cos(t)>0:
            g=lambda d,r:math.exp(-(d/r)**2)
            y+=nose*g(x,10 if z<=-19 else 12)
            y+=7*g(abs(x)-12,7)*g(z+34,6)
            y+=9*g(abs(x)-41,19)*g(z+19,14) - 4*g(abs(x)-46,13)*g(z+48,18)
            y+=3*g(abs(x)-35,14)*g(z,10)
            y+=4*g(abs(x)-29,18)*g(z-14,7)
            y+=3*g(abs(x)-13,11)*g(z+63,13)
            y-=3*g(x,14)*g(z+81,5)
        return p(x,y,z)
    def shape(pos,t,angle,i):return point(pi/2-angle,i) # the same way round as every other loft, or it faces inwards
    m.loft([(p(0,0,z),.07,.08,H) for z,*_ in sections],'face',40,axis=Z,warp=shape)
    # Map the painted orbital hollows, vermilion and cheek flush to height.
    rect=m.atlas.rect['face']
    for uv in m.uv[-((len(sections)-1)*40*4+80):-80]:
        row=round((uv[1]-rect[1])/rect[3]*(len(sections)-1))
        uv[1]=rect[1]+rect[3]*(sections[row][0]+115)/227
    def ridge(coords,key,side=Z,n=6):
        m.loft([(p(x,y,z),a*.001,b*.001,H) for x,y,z,a,b in coords],key,n,side)
    for s,_ in SIDES:
        def line(points,key,side=Z,n=6):
            ridge([(x*s,y,z,a,b) for x,y,z,a,b in points],key,side,n)
        m.ball(p(s*75,0,-12),(.012,.018,.031),H,'skin',10,5,(.18,.23*s,0))
        m.ball(p(s*82,7,-12),(.006,.013,.021),H,'ear',8,4,(.18,.2*s,0))
        line([(79,12,-25,2,2),(85,2,-14,3,3),(85,4,1,3,3),(81,12,2,2,2)],'skin',Y)
        if who=='hollow':continue
        # Convex almond with the inner tear duct lower than the outer canthus.
        eye=[(15,92,-2,.45,1),(22,90,0,3.6,4),(30,87.5,1,4.5,5.1),(38,84,1.4,3.2,3.8),(45,79,2,.45,1)]
        line(eye,'white',Z,10)
        for sign in (-1,1):
            lid=[(x,y+.2,z+sign*(a+1.5),1.5 if i in (0,4) else (4 if sign>0 else 3.2),5.1) for i,(x,y,z,a,b) in enumerate(eye)]
            line(lid,'skin')
            if sign==1:
                line([(x,y+4.8,z-2.15,1.17,1.1) for x,y,z,*_ in lid],'brow',Z,5)
        for key,y,r in [('iris',92.6,5.67),('pupil',94.15,3.91)]:
            m.ball(p(29*s,y,1.35),(.001*r,.00145,.00074*r),H,key,10,4,(0,0,-s*.33))
        m.ball(p(29*s-1,95.6,2.3),.00094,H,'eye',6,3)
        line([(12,100,12,1,1),(20,98,13,3.8,3),(34,93,17,4.2,3.5),
              (45,86,18,3,4),(56,73,13,.7,2)],'brow')
        m.ball(p(11*s,97,-34),(.0075,.0055,.005),H,'skin',10,4)
        m.ball(p(7.5*s,102,-37),(.0038,.00235,.0012),H,'ear',7,3)
        line([(0,97,-60,3,5),(6,97,-59,4,6),(15,96,-61,2.9,5),(25,92,-65,.6,1)],'lip')
        line([(0,97,-67,4,6),(9,97,-67,3.6,5),(18,95,-66,2,3),(25,92,-65,.6,1)],'lip')
        line([(0,102,-63,.85,1),(10,101.5,-63,.75,1),(18,98,-64,.75,1),(25,92,-65,.6,1)],'ear',Z,4)
    if who=='hollow':
        def mask(pos,t,a,i):
            pos=point(pi/2-a,i+1)
            pos.x*=1.105
            pos.y=pos.y*1.065+.006
            return pos
        m.loft([(p(0,0,z),.08,.1,H) for z,*_ in sections[1:]],'mask',32,axis=Z,warp=mask)
        for s,_ in SIDES:
            for key,y,r in [('ink',107,9),('glow',111,2.6)]:
                ridge([(s*12,y+1,-2,r*.4,3),(s*27,y,0,r,5),(s*47,y-8,4,r*.73,5),(s*60,y-20,7,1,2)],key)
            for i in range(3):
                m.box(p((i*10+7)*s,114-i*1.7,-70),(.004,.004,.027-i*.004),H,'ink',(0,s*.18,-s*.16))
        for path in [[(39,95,68),(21,110,46),(30,111,32),(19,114,13),(30,112,0)],
                     [(24,111,46),(6,111,45),(-8,115,34)],
                     [(-37,108,-5),(-24,110,-22),(-43,104,-46),(-34,106,-53),(-44,97,-89)]]:
            m.cord([p(*q) for q in path],.002,H,'ink',5)
    # Hair cap follows the hairline down to the nape. Locks have an asymmetric sweep.
    def scalp(pos,t,a,i):
        b=sin(a)
        z=-65+max(0,b+.65)*73
        h=z+(121-z)*t
        k=math.sqrt(max(.008,1-(max(0,h-32)/90)**2))
        return p(84*cos(a)*k,(106*b-4)*k,h)
    m.loft([(p(0,0,i),.08,.1,H) for i in range(7)],'hair',20,axis=Z,warp=scalp)
    if fit:
        from styling import style
        style(m,who,p,ridge)
    elif who in ('kestrel','hollow'):
        def hood(pos,t,a,i):
            b=sin(a)
            z=-158+max(0,b+.16)*186
            k=1-.94*t**4
            return p((111-18*t)*cos(a)*k,(-20+132*b)*k,z+(135-z)*sin(t*1.55))
        m.loft([(p(0,0,i),.1,.1,H) for i in range(9)],'coat',24,axis=Z,warp=hood)
        for s,_ in SIDES:
            m.cord([p(0,113,58),p(s*32,110,48),p(s*72,87,4),p(s*94,58,-59),p(s*102,12,-140)],.008,H,'trim',7)
            ridge([(s*32,91,77,7,9),(s*59,71,35,14,12),(s*71,56,-18,10,10),(s*66,63,-62,2,2)],'lock',X)
    else:
        for k in range(16):
            a=k*tau/16
            b=sin(a)
            end=-57+max(0,b+.68)*73
            if who=='cairn':
                end-=max(0,cos(a))**3*83
                end+=max(0,-cos(a))**4*39
            if who=='wick':end+=11*max(0,b)**3
            for_lock='lock' if k%3==0 else 'hair'
            sweep=.52 if who!='dynamo' else .18
            coords=[]
            for ang,r,z,width in [(a-sweep,.32,112,13),(a-sweep*.7,.69,102,24),
                                  (a,.97,end*.32+59,23),(a+.08,1.04,end+23,18),(a+.18,1,end-9,3)]:
                coords.append((cos(ang)*r*83,sin(ang)*r*105-5,z,width,width*.59))
            ridge(coords,for_lock,V((-sin(a),cos(a),0)),7)
        if who=='dynamo':
            for k in range(12):
                a=tau*k/12
                m.ball(p(56*cos(a),53*sin(a)-46,103+10*sin(4*a)),(.034,.032,.033),H,'lock' if k%3 else 'hair',8,4)
            for s,_ in SIDES:
                m.ball(p(s*35,98,59),(.032,.015,.024),H,'copper',10,5,(0,0,-s*.28))
                m.ball(p(s*35,106,59),(.026,.012,.018),H,'ink',10,4,(0,0,-s*.28))
                m.cord([p(s*13,117,61),p(s*29,119,66),p(s*47,111,66)],.002,H,'glow',5)
        if who=='wick':
            for s,_ in SIDES:
                ridge([(0,102,-51,4,3),(14*s,101,-55,7,5),(26*s,94,-63,6,4),(34*s,88,-80,1,1)],'brow')
                ridge([(69*s,36,-36,6,8),(57*s,61,-82,14,11),(40*s,79,-104,18,14),(10*s,85,-120,14,13),(0,83,-132,2,2)],'hair',X,8)
        if who=='cairn':
            for k in range(4):
                ridge(
                      [(-60,58,72+k*6,9,6),(-20,102,76+k*6,13,9),(38,97,50+k*8,12,8),(64,72,4+k*9,8,6),(72,61,-36+k*10,1,1)],'lock' if k==1 else 'hair')

    if who=='dynamo':
        for s,_ in SIDES:
            m.cord([p(s*43,94,58),p(s*74,55,53),p(s*84,14,38),p(s*81,-28,25)],.009,H,'pad',7,Z)
            m.ball(p(s*78,17,-23),.005,H,'copper')
    if who=='kestrel':
        for s,_ in SIDES:
            ridge([(s*5,88,63,12,10),(s*36,85,50,14,9),(s*57,75,20,12,9),(s*57,81,-4,2,2)],'hair',X,9)
    if who=='wick':
        for s,_ in SIDES:
            for k in range(6):
                x=9*k
                ridge([(s*x,92-x*.18,-83+2*k,9,7),(s*x,95-x*.18,-102+k*2,10,10),
                       (s*(x-2),92-x*.25,-136+5*k,2,3)],'hair' if k%2 else 'lock',X)
            ridge([(s*17,91,-10,1,1),(s*32,89,-12,1.3,1),(s*46,83,-8,.3,.5)],'lip',Z,5)
    if who=='cairn':
        for k in range(2):
            m.ball(p(-83,12,-26-k*9),.005,H,'glow' if k else 'steel')
    # Different facial planes and feature spacing, including all overlying details.
    for v in m.v[base:]:
        x,y,z=v.x*1000,v.y*1000,(v.z-1.66)*1000
        if y<35 or z>72 or who=='hollow':continue
        blend=min(1,(y-35)/30)
        def local(h,r):return math.exp(-((z-h)/r)**2)*blend
        if fit:
            jaw,width,chin,nose,tilt,brow,smile=fit[7:14]
            v.x*=1+(width-1)*local(-20,51)
            v.z-=chin*.001*local(-113,38)
            v.z+=.001*(tilt*local(0,9)*(abs(x)-26)/16+brow*local(17,9)*min(1,abs(x)/22)*(.76 if x>0 else -.35))
            v.z+=.001*smile*local(-64,10)*min(1,(x/23)**2)
            v.y+=.001*nose*local(-29,19)*math.exp(-(x/15)**2)
        elif who=='kestrel':
            v.x*=1-.096*local(-93,37)
            v.z+=.011*local(-98,58)+.002*local(0,11)*(abs(x)-28)/16
            v.y-=.005*local(-27,17)*math.exp(-(x/14)**2)
        elif who=='dynamo':
            v.x*=1+.14*local(-29,17)*math.exp(-(x/21)**2)+.093*local(-61,16)
            v.z+=.006*local(-100,42)+.003*local(-64,9)*(abs(x)/26)**2
            v.y-=.007*local(-27,19)*math.exp(-(x/14)**2)
        elif who=='wick':
            v.y+=.005*local(-27,20)*math.exp(-(x/14)**2)
            v.z-=.003*local(14,9)+.003*local(0,8)*(abs(x)-25)/23
        else:
            v.z+=.004*local(12,12)*(x/35)
            v.x*=1-.06*local(-70,27)
