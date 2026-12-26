"""Directional locks, field optics and millinery. Dimensions in millimetres."""
from math import sin,cos,pi,tau
from mathutils import Vector as V
from surface import SIDES,X,Y,Z
from patterns import MEASURE

def style(m,who,p,ridge):
    cut,beard,hat=MEASURE[who][14:17]
    H='head'
    if cut=='wave':
        ridge([(-65,54,60,19,14),(-36,69,94,34,33),(19,66,96,39,34),(61,53,71,29,14)],'hair',Y,10)
        for i in range(8):
            d=i*16
            ridge([(-63,55-d,43,6,8),(-66,65-d,94-i*3,18,14),(-32,80-d,123-i*2,20,21),
                   (23,89-d,117-i*2,19,23),(65,64-d*.91,92,17,13),(79,39-d*.7,38,2,4)],
                  'lock' if i in (0,4) else 'hair',Y,8)
        ridge([(-43,75,83,10,10),(-10,104,76,14,12),(36,100,69,13,10),(65,77,47,1,2)],'hair')
    if beard=='stubble':
        def whiskers(pos,t,a,i):
            b=sin(a)
            z=-118+35*t+max(0,1-b)**2*15*t
            k=.68+.34*sin(t*2)
            return p(66*cos(a)*k,46+55*b*k,z)
        m.loft([(p(0,0,i),1,1,H) for i in range(5)],'hair',20,axis=Z,warp=whiskers)
    for s,_ in SIDES:
        if beard=='stubble':
            ridge([(s*73,30,-16,4,4),(s*62,48,-67,13,9),(s*43,77,-93,14,8),(s*21,88,-106,7,5)],'hair',X)
            ridge([(s*1,101,-51,2,2),(s*12,100,-53,4,4),(s*23,93,-57,4,2),(s*29,90,-67,1,1)],'brow')
        if hat=='shades':
            ridge([(s*4,111,40,13,4),(s*28,111,43,19,6),(s*58,98,44,19,6),(s*83,62,44,11,5),(s*84,6,23,5,5)],'shade',Z,10)
            ridge([(s*3,114,57,2,3),(s*33,114,60,3,3),(s*58,101,61,3,3),(s*82,60,54,3,3)],'accent')
            ridge([(s*19,117,35,1,1),(s*37,115,41,2,2),(s*55,107,52,1,1)],'glass')
            m.ball(p(s*81,43,40),(.009,.015,.01),H,'copper')
        if beard=='pencil':
            ridge([(s*2,103,-54,1,2),(s*12,100,-55,2,3),(s*27,94,-52,1,1)],'brow')
        if beard in ('chops','whiskers'):
            ridge([(s*76,29,-8,5,5),(s*68,42,-41,13,10),(s*59,57,-71,17,10),(s*32,85,-82,2,2)],'hair',X)
        if cut in ('bob','plait','knot','crest','crop'):
            for i in range(6):
                a=(.874 if cut=='bob' else .657)+i*.44
                x,y=s*sin(a),cos(a)
                h={'bob':-109,'knot':-30,'plait':-63,'crest':-29,'crop':-22}[cut]+(60 if i==0 else 0)
                ridge([(x*34,y*53,96,13,9),(x*69,y*90,73,24,17),(x*81,y*102,26,21,13),
                       (x*84,y*103-8,h+22,20,13),(x*78,y*98-21,h,2,3)],'lock' if i==1 else 'hair',V((y,-x,0)),7)
        if cut=='plait':
            for i in range(2 if hat in ('rail','rain') else 6):
                m.ball(p(s*(57+7*sin(i*3)), -76-i*6, -24-i*20),(.024-i*.001,.022,.024),H,'hair' if i!=4 else 'accent',8,4)
        if hat=='half' and s>0:
            for k in (-1,1):
                ridge([(0,109,4,8,5),(14,104,k*11,6,5),(34,100,3+k*14,8,5),(55,85,8+k*14,13,5),
                       (76,53,24,16,6),(81,12,29,4,3)],'bone',Z,9)
            ridge([(49,94,-4,8,4),(56,86,-23,10,5),(51,84,-50,2,2)],'bone')
            ridge([(44,100,-9,3,2),(48,95,-21,3,2),(46,91,-36,1,2)],'accent')
    if cut=='crest':
        for i in range(9):
            y=84-i*20
            h=126-(i-3)**2*2
            ridge([(0,y,48,26,16),(0,y-7,h-19,32,20),(6,y-22,h+17,18,15),(9,y-36,h+27,3,2)],'lock' if i%3==0 else 'hair',X)
    if cut=='knot':
        for i in range(8):
            a=tau*i/8
            x,y=cos(a),sin(a)
            ridge([(x*26,y*26-61,69,14,16),(x*43,y*43-76,100,19,19),(x*33,y*33-77,139,18,16),
                   (x*9,y*9-73,149,11,12)],'lock' if i%3==0 else 'hair',V((-y,x,0)))
        if hat!='veil':ridge([(-71,-52,76,3,3),(54,-91,133,4,4),(98,-103,149,8,7)],'brass',Z)
        if hat!='band':ridge([(62,50,66,13,10),(40,88,69,19,13),(-23,106,54,19,12),(-68,70,11,13,9),(-61,76,-56,1,2)],'hair')
    def cap(rows,key,warp=None):
        m.loft([(p(0,y,z),a*.001,b*.001,H) for z,a,b,y in rows],key,24,axis=Z,warp=warp)
    if hat=='hard':
        cap([(41,88,115,0),(44,116,145,14),(54,118,145,14),(59,103,123,-1),(94,99,113,-4),
             (123,84,91,-5),(145,51,60,-7),(148,24,35,-7)],'accent')
        cap([(61,106,126,-2),(81,104,123,-2)],'pad')
        ridge([(0,117,77,18,10),(0,91,121,17,9),(0,36,147,17,10),(0,-58,141,16,9),(0,-111,92,16,9)],'accent',X)
        m.ball(p(0,128,77),(.031,.016,.027),H,'ink')
        m.ball(p(0,141,77),(.022,.009,.019),H,'glow')
    if hat=='watch':
        cap([(41,96,121,0),(92,96,121,-3),(121,78,97,-12),(141,56,64,-28),(151,21,28,-45)],'coat')
        cap([(39,97,122,0),(44,103,127,0),(79,101,128,-1),(83,96,120,0)],'accent')
        m.box(p(-41,120,58),(.04,.014,.035),H,'coat',(0,.08,.3))
    if hat=='dust':
        # A split brow shield and folded-down ear protectors.
        cap([(25,96,111,0),(46,97,116,-1)],'strap')
        for s,_ in SIDES:
            m.ball(p(87*s,0,-8),(.017,.033,.043),H,'pad',10,5)
            m.ball(p(99*s,0,-8),(.01,.024,.03),H,'accent',9,4)
            ridge([(s*3,109,38,5,7),(s*44,103,40,9,9),(s*73,73,36,8,7),(s*91,16,9,6,5)],'steel')
        for i in range(5):
            x=(i-2)*26
            ridge([(x,80,56,12,13),(x,61,101,19,22),(x-9,25,123,22,21),(x-7,-36,111,18,22),(x,-83,60,6,8)],'lock' if i==1 else 'hair',X)
    if hat=='band':
        cap([(33,91,116,0),(68,92,114,0)],'accent',lambda v,t,a,i:v+Z*(.009*cos(a+.6)))
        cap([(35,93,118,0),(48,94,117,0)],'pad')
        for i in range(2 if who=='stoker' else 0):
            ridge([(53,-93,45,16,12),(83,-112,63+i*21,18,14),(132-i*10,-125,45+i*72,1,3)],'accent')
    if hat in ('site','dock','bow','porter','peak','rail','nurse','wide','straw','court'):
        formal=hat in ('peak','rail','court','porter')
        broad=hat in ('wide','straw','bow')
        flat=hat in ('porter','dock','site')
        h=124 if flat else 159 if broad else 166 if hat=='court' else 141
        a=104 if hat in ('porter','court') else 121 if flat or formal else 103
        key='grain' if hat=='straw' else 'accent' if hat=='site' else 'coat'
        def shape(v,t,angle,i):
            v.z+=.014*cos(angle) if flat or hat=='bow' else .012*sin(angle)
            if flat:v.y+=t*.024
            if hat=='porter':v.z-=.022*sin(angle)*t
            return v
        cap([(37,94,118,-3),(59,99,119,-2),(h-37,a,134,-5),(h-10,a*.91,118,-8),(h,72,87,-8)],key,shape)
        cap([(42,97,122,-2),(65,106,127,-2)],'accent' if key!='accent' else 'grip',shape)
        if broad:
            r=157 if hat=='bow' else 219 if hat=='straw' else 194
            cap([(39,r-7,r+12,0),(44,r,r+18,0),(51,r,r+18,0),(61,94,117,0)],key,
                lambda v,t,a,i:v+Z*(.015+.013*cos(2*a)+.006*sin(a*3)))
        elif hat not in ('nurse','dock'):
            cap([(31,89,54,119),(38,94,64,117),(47,86,62,107)],'grip' if formal else key,
                lambda v,t,a,i:v-Z*(.01*sin(a)))
        if hat=='straw':
            for i in range(3):
                cap([(71+i*6,107,132,-2),(75+i*6,108,133,-2)],'bone' if i==1 else 'pad',shape)
        if hat=='site':
            ridge([(-67,99,72,4,5),(0,136,67,4,5),(71,98,69,4,4)],'bone')
        if formal and hat!='porter':
            m.ball(p(0,126,67),(.023,.009,.024),H,'brass')
            ridge([(-16,136,68,3,2),(0,137,59,3,2),(16,136,68,3,2)],'pad')
    if cut=='curls':
        for i in range(14):
            a=tau*i/14
            for h,r in [(21,26),(-15,29)]:
                if sin(a)>.58:continue
                m.ball(p(86*cos(a),107*sin(a)-12,h+13*sin(5*a)),(r*.001,r*.001,.036),H,'lock' if i%3==1 else 'hair',8,4)
    if beard in ('whiskers','full','walrus'):
        for s,_ in SIDES:
            ridge([(s*2,101,-50,5,6),(s*17,102,-56,10,7),(s*32,95,-61,8,6),(s*49,86,-56 if beard=='walrus' else -75,2,2)],'hair')
            if beard=='full':
                ridge([(s*71,28,-16,6,6),(s*58,53,-62,23,15),(s*43,73,-103,24,18),(s*19,81,-123,21,19),(0,80,-144,9,9)],'hair',X)
                for i in range(5):
                    x=s*i*10
                    ridge([(x,93-i*3,-72,8,6),(x,98-i*3,-103,14,12),(x*.78,92-i*3,-151+i*4,3,4)],'lock' if i==3 else 'hair',X)
    if hat=='stars':
        for s,_ in SIDES:
            ridge([(s*2,109,38,4,3),(s*35,103,49,7,5),(s*71,65,71,5,4),(s*80,9,62,3,4)],'brass')
            m.ball(p(s*80,17,-38),(.008,.009,.028),H,'glow',7,3)
        m.ball(p(0,111,36),(.009,.006,.015),H,'glow',6,3)
    if hat=='filter':
        cap([(-113,43,54,37),(-88,65,83,37),(-53,75,97,32),(-24,67,89,32),(-15,29,67,49)],'grip')
        for s,_ in SIDES:
            ridge([(s*58,78,-56,22,22),(s*81,98,-59,29,27),(s*91,106,-59,27,26)],'accent')
            ridge([(s*85,101,-59,24,24),(s*96,111,-59,23,22)],'ink')
            ridge([(s*63,71,-44,9,5),(s*84,34,0,9,6),(s*85,-8,38,8,5)],'strap')
        for i in range(4):
            ridge([(-24,126,-48-i*11,2,3),(0,131,-48-i*11,3,3),(24,126,-48-i*11,2,3)],'steel')
    if hat=='veil':
        cap([(64,98,112,-4),(98,111,133,0),(114,96,128,4),(128,66,107,-3)],'felt',
            lambda v,t,a,i:v+Z*(.016*sin(a)-.011*cos(a*2)))
        ridge([(-58,91,66,4,4),(0,111,72,6,6),(55,98,68,4,4)],'accent')
        m.ball(p(0,116,74),(.01,.005,.013),H,'glow')
    if hat=='muffs':
        for s,_ in SIDES:
            m.ball(p(s*91,4,-6),(.033,.049,.061),H,'grip',12,6)
            m.ball(p(s*112,4,-6),(.016,.038,.048),H,'accent',12,5)
            ridge([(s*97,4,7,13,7),(s*91,0,75,14,8),(s*49,0,118,14,8),(s*4,0,127,14,8)],'steel',Y)
        ridge([(-107,36,-16,4,5),(-90,84,-52,4,5),(-39,103,-69,7,6)],'ink')
    if hat=='leaf':
        cap([(33,97,119,0),(74,105,123,0),(119,86,99,0),(138,43,53,0)],'pad')
        cap([(42,105,126,0),(57,110,128,0)],'coat',lambda v,t,a,i:v+Z*(.013*cos(a)))
        for i in range(6):
            ridge([(84,46,32,8,7),(108,18-i*17,67+i*6,17,9),(127-i*7,10-i*26,88+i*15,2,3)],'accent' if i in (1,4) else 'coat',Y)
    if hat=='rain':
        cap([(39,109,139,-4),(51,145,163,0),(59,144,162,0),(68,105,132,0),(114,91,111,-8),(139,62,76,-9),(146,22,31,-9)],'accent',
            lambda v,t,a,i:v+Z*(.024*sin(a)-.012*cos(a*2)))
        cap([(76,110,139,-4),(93,106,134,-4)],'coat',lambda v,t,a,i:v+Z*(.024*sin(a)-.012*cos(a*2)))
    if hat=='wrap':
        cap([(38,99,119,-4),(79,113,136,-8),(123,106,108,-32),(157,69,63,-61),(167,29,30,-75)],'accent',
            lambda v,t,a,i:v+Z*(.021*sin(a*2+t*4)))
        cap([(39,104,125,-5),(59,109,133,-6),(71,112,135,-7)],'coat',lambda v,t,a,i:v+Z*(.017*cos(a+.5)))
        for s,_ in SIDES:
            m.ball(p(84*s,9,-43),(.009,.009,.017),H,'brass')
    if hat in ('wide','optics'):
        from tailor import casting,hoop
        for s in ([1] if hat=='wide' else [-1,1]):
            o=p(33*s,111,3 if hat=='wide' else 29)
            d=V((s*.21,1,.03))
            casting(m,o,d,[(-.032,.037),(-.009,.042),(.006,.036),(.028,.03),(.035,.034)],'brass',H)
            casting(m,o,d,[(.032,.029),(.038,.028)],'shade',H)
            hoop(m,o+d*.039,.022,'accent',.002,H)
            m.ball(o+d*.041+Z*.009-X*.007,.004,H,'glow')
            ridge([(s*51,92,13,7,6),(s*78,54,17,9,6),(s*86,2,8,6,4)],'pad')
            if s==1 and hat=='optics':
                hoop(m,p(87,135,65),.028,'brass',.005,H)
                m.cord([o+X*.024,p(68,135,48)],.005,H,'steel')
        if hat=='optics':
            ridge([(-32,113,31,5,5),(0,128,43,5,6),(32,113,31,5,5)],'brass')
            for i in range(9):
                a=tau*i/9
                x,y=cos(a),sin(a)
                h=115+14*cos(a*4)
                ridge([(65*x,86*y-8,56,18,13),(83*x,98*y-16,85,31,25),
                       (65*x,82*y-26,h,33,28),(41*x-14,49*y-25,h+25,27,19),
                       (32*x-28,54*y-22,h+5,10,8)],'hair' if i%2 else 'lock',V((-y,x,0)),8)
