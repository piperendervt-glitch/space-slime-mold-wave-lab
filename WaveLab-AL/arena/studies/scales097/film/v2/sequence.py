"""Director's cut for the perturbation study. All plots are driven by the integrated runs."""
import cut
from scenes import *
import scenes as s
import optical

db=cut.lines(cut.TMP/'trials.json')
period=db['period']
cases={}
for case in db['rows']:
    case['trace']=np.asarray(case['trace'])
    cases[(case['mode'],case['offset'],case['dv'])]=case
def trial(mode='live',offset=2000,dv=1):return cases[mode,offset,dv]
pa,pb=trial(),trial(offset=-2000)
modes=[('held','Frozen',BLUE),('replay','Replay',G),('live','Live',C)]
orig=trial(dv=0)
def title(eyeb,title,size=68):
    badge();eyebrow(96,92,eyeb);txt((90,190),title,size,WHT,'s')
def bg(r,t,u):
    r.start(t,moon=(2463,1388,674),key=(-.81,.47,-.57),longitude=.23+.04*u,shift=(110*u,90),dim=.76,haze=.45)
def pop(u,v=0,d=.11):return smooth((u-v)/d)
def body(r,t,pt,scale,record,ang,roll,light=1):
    r.mesh(t,pt,scale,ang,roll,record[4:6],tuple(sat((x-204)/86) for x in record[9:11]),light)
def intro(r,t,u,sec):
    z=smooth(u)
    r.start(t,moon=(1720-215*u,1962-60*u,1340+40*u),sun=(1402+105*u,701-511*z,67),key=(-.41,.83,-.72),longitude=.028+.025*u,shift=(60*u,19*u))
    body(r,t,(1670-361*z,729-182*z),122+204*z,pa['before'],(-1.,.46-.46*z,.45+.4*z),-.64+1.07*z)
    a=pop(u,.08,.17)
    eyebrow(107,263,'L U N A   6 0    /    L U N A R   S I M U L A T I O N',a)
    txt((97,411+24*(1-a)),'SPACE',134,WHT,'b',alpha=a)
    txt((97,547+24*(1-a)),'SLIME MOLD',134,WHT,'b',alpha=a)
    b=pop(u,.37,.17)
    line((108,665),(811,665),FAINT,2,b)
    txt((107,740),'The feedback test',61,C,'l',alpha=b)
def timing(r,t,u,sec):
    m=(1306,546,291);tr=(420,.96,.21,.88)
    r.start(t,moon=m,key=(-.89,.43,.2),track=tr,shift=(107*u,24),longitude=-.22+.11*u)
    badge();eyebrow(104,246,'T H E    C H A L L E N G E')
    txt((98,351),'Same orbit',79)
    txt((98,453),'Different timing',79,C,alpha=pop(u,sec[1]-.07))
    a=pi*(1.18+.75*u)
    for j,(delta,col) in enumerate([(.36,G),(-.36,BLUE)]):
        p=orbitpos(m,tr,a+delta)
        dot(p,34,col,.88,True,3)
        body(r,t,p,22,(pa if j==0 else pb)['trace'][0],(-1.,.2,.83),.5-j*.8)
        y=632+100*j
        k=pop(u,sec[2]-.042+(1-j)*.22)
        dot((119,y),10,col,k)
        txt((151,y),['Ahead','Behind'][j],39,col,'s',alpha=k)
        arrow((321,y),(396,y),col,k)
        txt((433,y),['Fall back','Catch up'][j],40,WHT,'s',alpha=k)
    tail(m,tr,a,t,ln=.24)
    dot((1097,991),7,C)
    txt((1121,990),'Target',28,C);txt((1275,990),'Spacing enlarged',28,D,'r')
def boundary(r,t,u,sec):
    r.start(t,moon=(-114,1470,691),key=(.72,.35,-.52),shift=(100*u,-89),dim=.86,haze=.64)
    title('T H E    I N F O R M A T I O N    G A P','What can the sail sense?')
    k=pop(u,sec[1]-.05);b=pop(u,sec[2]-.06)
    line((942,328),(942,881),FAINT,2,.7*k)
    txt((111,358),'Simulator',52)
    txt((110,440),'Measures the true distance',36,D,'r')
    p=231+90*u
    dash((p,656),(p+438,656),D,3,.83)
    signal((p,656),C,t,1.2)
    body(r,t,(p+438,656),80,pa['before'],(-.97,.12,.74),.41)
    txt((p+184,600),'2,000 m',49)
    txt((p,742),'Target',30,C,'s','mm')
    txt((p+438,798),'Sail',30,D,'s','mm')
    txt((1052,358),'Controller',52,C,alpha=k)
    txt((1053,440),'No direct distance reading',36,D,'r',alpha=k)
    for ix,lab in enumerate(['Shadow entry','Shadow exit','Sun–sail–Moon alignment']):
        y=568+111*ix;vis=b*pop(u,sec[2]-.06+ix*.073)
        if ix<2:
            dot((1084,y),23,BLUE,vis,True,3)
            s.ui.pieslice((1061,y-23,1107,y+23),-90+ix*180,90+ix*180,color(BLUE,vis))
        else:
            line((1058,y),(1110,y),G,2,vis)
            for j in range(3):dot((1060+j*24,y),[10,4,7][j],G,vis)
        txt((1148,y),lab,39,WHT,'s',alpha=vis)
    txt((1054,952),'Ideal sensors and a synchronized clock',29,D,'r',alpha=b)
def clockface(r,t,u,sec):
    m=(2120,782,456)
    r.start(t,moon=m,key=(-.67,.53,-.66),shift=(122*u,56),longitude=.1+.08*u,dim=.93)
    title('F I R S T    O R B I T','Early or late?')
    x0,scale=885,338
    for d in range(-20,21):
        x=x0+scale*d/10
        line((x,558),(x,558+(23 if d%10==0 else 11)),D,3 if d%10==0 else 1,.76)
        if d%10==0:txt((x,628),('0' if not d else f'{d/10:+.0f} s'),33,D,'m','mm')
    dash((x0,390),(x0,852),WHT,3,.91,21)
    txt((x0,348),'Expected shadow midpoint',37,WHT,'s','mm')
    for i,(off,lab,c) in enumerate([(2000,'Ahead',G),(-2000,'Behind',BLUE)]):
        ev=trial(offset=off)['events'][0]
        dt=(ev['tin']+ev['tout']-period)/2
        w=pop(u,sec[1]-.17+i*.18,.21)
        y=471+i*294;x=x0+scale*dt*w
        line((x0,y),(x,y),c,5,w);signal((x,y),c,t,1.,w)
        txt((x+(-31 if i==0 else 31),y),lab,46,c,'s','rm' if not i else 'lm',w)
        txt((x,y-68),f'{abs(dt):.2f} s '+('early' if dt<0 else 'late'),37,c,'s','mm',w)
    txt((94,977),'Measured time minus expected time',31,D,'r')
def rules(r,t,u,sec):
    r.start(t,moon=(2035,1636,764),key=(-.6,.45,-.7),shift=(26,101*u),dim=.83,haze=.75)
    title('S C O R I N G    T H E    F L I G H T','Two rules for the last ten orbits')
    for j,(desc,val) in enumerate([('Distance to target','1,000 m'),('Relative speed','50 mm/s')]):
        a=pop(u,sec[j+1]-.03,.14);y=375+j*227
        txt((102,y),desc,40,D,'r',alpha=a)
        txt((105,y+95),'≤ '+val,77,C if not j else BLUE,alpha=a)
    ctr=(1381,564);p=(1485,674)
    k=pop(u,sec[1]-.06,.16);b=pop(u,sec[2]-.04,.15)
    dot(ctr,272,C,k*.06);dot(ctr,272,C,k*.64,True,3)
    signal(ctr,C,t,1.22)
    txt((1350,546),'Target',32,C,'s','rm')
    body(r,t,p,48,pa['before'],(-1.,.1,.68),.19+.45*u)
    txt((p[0]+5,p[1]+95),'Sail',30,WHT,'s','mm')
    dash(ctr,p,D,2,.91*k,14)
    for pos,dy,col in [(ctr,181,C),(p,146,BLUE)]:arrow((pos[0]+13,pos[1]-22),(pos[0]+97,pos[1]-dy),col,b,6,22)
    txt((1383,918),'Velocity arrows enlarged',29,D,'r','mm',b)
    txt((102,927),'Both limits must hold throughout orbits 71–80.',33,D,'r')
def pivot(r,t,u,sec):
    w=smooth(u)
    r.start(t,moon=(1760-240*w,657,660-132*w),key=(-.44,.38,-.87),sun=(924+191*w,550-430*w,40),longitude=.22+.06*u,shift=(163*u,150))
    body(r,t,(1718-467*w,804-274*w),85+214*w,pa['before'],(-1,.07+.4*w,.32+.61*w),.69-.87*w)
    eyebrow(105,324,'B E Y O N D    T H E    T U N I N G    R U N S')
    txt((97,459),'An unexpected',96,WHT,'b',alpha=pop(u,.03,.21))
    txt((97,581),'push',112,C,'b',alpha=pop(u,.24,.18))
    txt((104,755),'Same controller    /    No retuning',39,D,'r',alpha=pop(u,sec[1]-.04))
    badge()
