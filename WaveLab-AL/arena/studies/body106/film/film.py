"""Phase 106. Offline 3-D visualization with H.264 output and separate selectable text files."""
import sys,json,csv,subprocess as sp, time, math, os
from pathlib import Path
from functools import lru_cache
from math import cos,sin,pi
from PIL import Image,ImageDraw,ImageFont,ImageColor
import numpy as np
import cv2
here=Path(__file__).resolve().parent
work=here.parents[4]/'verify-sun097'/'body106-film'
sys.path.insert(0,str(here.parents[1]/'scales097'/'film'))
import render as ren
from render import W,H,norm,sat,smooth,mix,glfw
from sail106 import Sail106
import scenes as s
ren.Organism=Sail106
db=json.loads((work/'telemetry.json').read_text())
rec=db['rows']
for k,q in rec.items():
    q['frames']=np.array(q['frames'])
    q['profile']=np.array(q['profile'])
with (here.parent/'stress.csv').open() as stream:
    stress=[x for x in csv.DictReader(stream) if x['L_mm']=='24']
stats={m:[x for x in stress if x['name']==m] for m in ('baseline','locked','silent')}
assert all(len(rows)==32 for rows in stats.values())
assert [r['both'] for r in stats['baseline']]==[r['both'] for r in stats['silent']]
assert sum(r['both']=='true' for r in stats['baseline'])==30
assert all(r['aligned']=='true' for r in stats['baseline'])
assert all(r['aligned']=='false' for r in stats['locked'])
C='#68f0d4';B='#8ecaff';G='#ffc172';D='#b5cbdc';WHT='#f4f9ff';F='#587287';RED='#ff9d78'
tau=2*pi
def frame(lap,k='live'):
    a=rec[k]['frames'];i=min(max(1,np.searchsorted(a[:,0],lap)),len(a)-1);v=a[i-1];w=a[i]
    f=sat((lap-v[0])/(w[0]-v[0]))
    out=v+f*(w-v)
    out[8:10]=(v if f<.5 else w)[8:10]
    return out
def ease(a,x,y):return smooth((a-x)/(y-x))
def color(c,a=1):return (*ImageColor.getrgb(c),round(sat(a)*255))
def tr(ja,en):return ja if lang=='ja' else en
@lru_cache(None)
def font(sz,k,ja):
    face=('YuGothB.ttc' if k in ['b','d','s'] else 'YuGothM.ttc') if ja else {'s':'seguisb.ttf','l':'segoeuil.ttf','r':'segoeui.ttf','b':'segoeuib.ttf','d':'bahnschrift.ttf','m':'consola.ttf'}[k]
    return ImageFont.truetype('C:/Windows/Fonts/'+face,int(sz))
def txt(x,y,text,size=36,c=WHT,k='s',anchor='lm',a=1,mw=None):
    if a<.005:return
    text=str(text);isjp=any(ord(letter)>1000 for letter in text)
    face=font(size,k,isjp)
    if mw and face.getlength(text)>mw:
        face=font(int(size*mw/face.getlength(text)),k,isjp)
    style=dict(font=face,anchor=anchor)
    ui.text((x+1,y+2),text,fill=(0,6,15,round(210*sat(a))),**style)
    ui.text((x,y),text,fill=color(c,a),**style)
def rule(x,y,end,k=1):s.line((x,y),(end,y),F,2,k*.65)
def title(n,small,ja,en,k=1):
    txt(94,83,'LUNA 60     /     106      +      '+small,27,C,'d',a=k)
    txt(90,168,tr(ja,en),60,WHT,'s',a=k,mw=1590)
    txt(1823,83,'SIMULATION      '+str(n).zfill(2)+'  /  13',25,D,'m','rm',k)
def space(r,t,u,dim=.65):
    r.start(t,moon=(2310-38*u,1650,840),key=(-.64,.69,-.16),shift=(34*t,10*u),dim=dim,haze=.54,longitude=.048+.03*u)
def normal(r,t,center,scale,eye,roll,f,expand=0,lit=None):
    r.org.expand=expand
    return r.mesh(t,center,scale,eye,roll,f[4:6],tuple(sat((k-194)/90) for k in f[6:8]),f[8] if lit is None else lit)
def bodypose(r,t,center,scale,f,yaw_gain=1,roll=0):
    # Body (X,Y,Z) maps to local model (Y,-Z,-X). View the orbital plane obliquely.
    a=f[1]*yaw_gain*pi/180
    M=np.array([[0,0,-1],[1,0,0],[0,-1,0.]])
    P=np.array([[cos(a),-sin(a),0],[sin(a),cos(a),0],[0,0,1.]])
    z=norm([-.33,.35,1.]);x=norm(np.array([1,0,0])-z*z[0]);y=np.cross(z,x)
    R=np.stack((x,y,z))@P@M
    m=np.eye(4);m[0,:3]=R[0]*2*scale/W;m[1,:3]=R[1]*2*scale/H;m[2,:3]=-R[2]*.27;m[3,:3]=-R[2]/6.8
    m[0]+=m[3]*(center[0]/W*2-1);m[1]+=m[3]*(1-center[1]/H*2)
    r.org.expand=0
    r.org.draw(m,np.eye(4),6.8*R[2],M.T@P.T@np.array([-1.,0,0]),t,*f[4:6],*[sat((k-194)/90) for k in f[6:8]],.32+.68*f[8])
    def screen(b):
        v=m@np.array([*b,1]);return (1+v[0]/v[3])*960,(1-v[1]/v[3])*540
    return screen
def call(p,elbow,pos,text,col,k,side='lm',w=440):
    if k<.01:return
    s.dot(p,9,col,k,True,3);s.dot(p,3,WHT,k)
    s.path([p,elbow,pos],col,2,k*.96)
    txt(pos[0],pos[1]-34,text,35,col,'s',side,k,w)
def strip(x,y,rows,values,k=1,width=592,step=102):
    for i,((j,e),n) in enumerate(zip(rows,values)):
        a=ease(k,.12*i,.18+.12*i);yy=y+i*step
        rule(x,yy-49,x+width,a)
        txt(x,yy,tr(j,e),33,D,'r',a=a,mw=width*.59)
        txt(x+width,yy,n,43,WHT,'d','rm',a,width*.40)
def graph(x0,y0,w,h,xmin,xmax,ymin,ymax,lines,at,xticks,yticks,limit=None,shade=None,unit='',xlabel=''):
    px=lambda x:x0+w*(x-xmin)/(xmax-xmin)
    py=lambda y:y0+h*(1-(y-ymin)/(ymax-ymin))
    if shade:ui.rectangle((px(shade[0]),y0,px(shade[1]),y0+h),fill=(21,68,73,145))
    for j in yticks:
        yy=py(j);rule(x0,yy,x0+w,.6)
        txt(x0-18,yy,f'{j:g}',26,D,'d','rm')
    for j in xticks:
        xx=px(j)
        s.line((xx,y0),(xx,y0+h),F,1,.45)
        txt(xx,y0+h+32,f'{j:g}',27,D,'d','mm')
    if limit is not None:
        s.dash((x0,py(limit)),(x0+w,py(limit)),WHT,2,.72,15)
    txt(x0,y0-34,unit,28,D,'r');txt(x0+w,y0+h+76,xlabel,26,D,'r','rm')
    for xy,c in lines:
        xs=xy[:,0];ys=xy[:,1];sel=(xs>=xmin)&(xs<=at)&(xs<=xmax)
        arr=np.column_stack((px(xs[sel]),py(ys[sel])))
        points=[tuple(p) for p in arr]
        if len(points)>1:
            s.path(points,c,5)
            s.dot(points[-1],8,c);s.dot(points[-1],3,WHT)
    if xmin<at<xmax:s.line((px(at),y0),(px(at),y0+h),D,1,.6)
def intro(r,t,u,b):
    a=smooth(u)
    r.start(t,moon=(1600-130*u,2170-125*u,1430),sun=(1100-144*u,736-520*a,62),key=(-.59,.57,-.61),shift=(65*u,35*u),longitude=.06+.018*u)
    normal(r,t,(1630-291*a,644-136*a),143+155*a,(.85+.28*u,.36-.56*u,1.16-.78*a),.54-.77*a,frame(.72+.53*u))
    p=ease(u,.045,.22)
    txt(98,288,'L U N A   6 0     /     P H A S E    1 0 6',32,C,'d',a=p)
    if lang=='ja':
        txt(89,436+26*(1-p),'宇宙モジホコリ',99,WHT,'b',a=p)
        txt(96,569,'光で姿勢を戻す身体',58,C,'s',a=ease(u,.27,.45))
    else:
        txt(90,415,'SPACE',119,WHT,'b',a=p)
        txt(89,538,'SLIME MOLD',119,WHT,'b',a=p)
        txt(98,668,'A sail that steadies itself',53,C,'l',a=ease(u,.27,.45))
    txt(101,829,tr('月周回  /  数値シミュレーション','LUNAR ORBIT    /    NUMERICAL SIMULATION'),29,D,'d',a=ease(u,.47,.62))
def orbit(r,t,u,b):
    # Schematic foreground arc. The goal and the lead marker share the same orbit.
    m=(1284-92*u,573,300+25*u);track=(503+20*u,.785,.20-.16*u,.92)
    r.start(t,moon=m,key=(-.83,.35,.43),track=track,longitude=.13+.067*u,shift=(-91*u,30))
    title(2,'ORBIT','目標とのずれ','Ahead of a moving target')
    ang=pi*(1.055+.60*u);p=s.tail(m,track,ang,t,ln=.50)
    txt(p[0],p[1]-55,tr('目標','Target'),33,C,'s','mm')
    txt(99,356,tr('月面からの高さ','Lunar altitude'),34,D,'r')
    txt(93,446,'100 km',85,WHT,'d')
    q=ease(u,b-.05,b+.12)
    strip(103,643,[('進行方向のずれ','Initial lead'),('初期の傾き','Initial tilt')],['+2 km','1°'],q,width=491)
    pt=s.orbitpos(m,track,ang+.49*q)
    if q>.04:
        normal(r,t,pt,68*q,(1,.23,.7),.47-.32*u,frame(.93))
        s.dot(pt,94*q,G,q,True,2)
        if q>.85:txt(pt[0],pt[1]-118,tr('帆','Sail'),33,G,'s','mm',q)
    txt(98,982,tr('体の大きさと間隔を拡大表示','Sail and separation enlarged'),29,D,'r')
def body(r,t,u,b):
    e=ease(u,b-.16,b+.28)
    r.start(t,moon=(204,1890,997),key=(.75,.41,-.5),dim=.84,shift=(100*u,30))
    title(3,'ANATOMY','反射鱗と受光網','Anatomy of the sail')
    z=1.45-.99*ease(u,0,.78)
    f=frame(.04+.25*u)
    proj=normal(r,t,(1246-84*e,559),340-61*e,(1,.23-.20*u,z),-.31+.32*ease(u,0,.77),f,e)
    strip(98,366,[('幅','Width'),('総質量','Mass'),('反射鱗','Mirrors')],['51.2 mm','10 g','60'],ease(u,0,.40),width=446)
    call(proj((-.375,.625,0)),(935,264),(787,264),tr('反射鱗','Mirrors'),C,ease(u,.24,.36)*(1-e),w=248)
    d=15.242385/25.6+.47*e
    call(proj((0,0,d)),(787,788),(658,788),tr('質量球','Ballast'),B,e)
    call(proj((1,.625,-.9375-.94*e)),(1669,206),(1815,206),tr('受光網','Light mesh'),G,e,'rm')
    call(proj((0,0,-d)),(1541,932),(1740,932),tr('質量球','Ballast'),B,e,'rm')
    txt(98,760,tr('網までの距離','Mesh offset'),32,D,'r',a=e)
    txt(98,845,'24 mm',70,C,'d',a=e)
    txt(1819,994,tr('分解図  /  部材の間隔を拡大','Exploded view   /   Spacing enlarged'),28,D,'r','rm',e)
def mesh(r,t,u,b):
    space(r,t,u,.79)
    title(4,'HYPOTHESIS','光が押す場所を変える','Moving the center of pressure')
    lap=mix(.735,1.11432,ease(u,.04,.89));f=frame(lap)
    q=normal(r,t,(1284,496),275,(-.86+.31*u,.26,-.86),-1.33+.17*u,f,0)
    # In model coordinates +x = physical +Y. Enlarge this small shift on the web only.
    a=q((0,0,-.9375));p=q((f[3]*55/25.6,0,-.9375));k=ease(u,.24,.4)
    s.dot(a,13,D,1,True,2);s.line((a[0]-25,a[1]),(a[0]+25,a[1]),D,2);s.line((a[0],a[1]-25),(a[0],a[1]+25),D,2)
    if k:
        s.line(a,p,'#121829',11,k)
        s.arrow(a,p,G,k,6,20);s.dot(p,29,'#121829',k*.88);s.signal(p,G,t,1.35,k)
        call(p,(p[0]-119,p[1]+24),(p[0]-228,p[1]+24),tr('作用点','Pressure center'),G,k,'rm',294)
    txt(97,365,tr('網の中心からの移動','Shift across the mesh'),38,D,'r')
    txt(90,492,f'{f[3]:.3f} mm',91,G,'d')
    txt(99,604,tr('熱が片側に偏る','Uneven heating'),39,WHT,'s',a=ease(u,.19,.35))
    s.arrow((121,668),(121,742),C,ease(u,.42,.54))
    txt(99,807,tr('光圧の作用点が移る','The pressure center moves'),42,C,'s',a=ease(u,.47,.67))
    txt(98,976,tr('作用点の移動を55倍に拡大  /  仮説','Displacement ×55   /   Hypothetical response'),28,D,'r')

def compare(r,t,u,b):
    space(r,t,u,.53)
    title(5,'POINTING','揺れは収まるか','Which sail settles?')
    lap=np.interp(u,[0,.18,b,b+.115,.94,1],[0,0,.27,.62,4.95,5.45])
    txt(1816,165,f'{lap:.2f} '+tr('周','orbits'),35,D,'d','rm')
    s.line((960,252),(960,939),F,2,.6)
    for j,(mode,c,name) in enumerate([('locked',G,tr('受光中心を固定','Fixed pressure center')),('live',C,tr('熱で受光中心が移動','Heat shifts the center'))]):
        x=492+j*928;f=frame(lap,mode)
        txt(x,270,name,42,c,'s','mm')
        s.dash((x-360,579),(x+360,579),D,2,.76,20)
        q=bodypose(r,t,(x-8,579),184,f,7)
        a=q((0,0,1.46));z=q((0,0,-1.46))
        s.line(a,z,c,3,.77);s.dot(a,7,c);s.dot(z,7,c)
        txt(x,877,f'{abs(f[1]):.3f}°',57,c,'d','mm')
    txt(95,997,tr('姿勢の傾きのみ7倍に拡大  /  数字は計算値','Tilt exaggerated ×7   /   Values show the simulated angles'),27,D,'r')
def kick(r,t,u,b):
    k=ease(u,.44,.49)
    m=(1298+25*u,1684-80*u,1002);trc=(1312-42*u,1.,0.,1.)
    r.start(t,moon=m,key=(-.8,.38,-.5),track=trc,longitude=.06+.052*u,shift=(70*u,120))
    title(6,'PERTURBATION','40周後に外乱を加える','An unexpected push at orbit 40')
    lap=np.interp(u,[0,.44,1],[39.951,40.,40.055])
    f=frame(lap);p=s.orbitpos(m,trc,pi/2-.245+.482*u)
    # Approach the upper arc from the right. Screen displacement is schematic.
    s.tail(m,trc,pi/2-.245+.482*u,t,ln=.39)
    normal(r,t,p,111+28*u,(1,.34,.72),.28-.52*u,f)
    txt(96,363,tr('経過周回','Elapsed orbits'),34,D,'r')
    txt(88,461,f'{lap:.3f}',90,WHT,'d')
    strip(101,686,[('進行方向','Forward speed'),('回転','Spin rate')],['+1 mm/s','+0.00015°/s'],k*.45+ease(u,.64,.82)*.55,width=655,step=111)
    p0,p1=p
    if u>.44:
        v=sat((u-.44)/.15)
        s.dot(p,135+190*v,G,(1-v)*.99,True,6)
        s.arrow((p0-159,p1),(p0-356,p1-11),G,k,5,23)
        v=ease(u,.61,.8)
        arc=[(p0+181*cos(a),p1+181*sin(a)) for a in np.linspace(-.75,1.2,42)]
        s.path(arc,B,4,v);s.arrow(arc[-2],arc[-1],B,v,4,20)
    txt(98,952,tr('矢印は模式図','Arrows schematic'),28,D,'r')
def settle(r,t,u,b):
    space(r,t,u)
    title(7,'RECOVERY','外乱から姿勢が戻るまで','Recovery after the push')
    stop=rec['live']['q']['lastBad']
    lap=40+float(np.interp(u,[0,.35,.75,.96,1],[.055,.72,stop-40,1.94,2.0]))
    f=frame(lap)
    k=ease(u,.735,.80)
    q=bodypose(r,t,(402,531),201,f,42)
    a=q((0,0,1.49));z=q((0,0,-1.49))
    s.dash((80,518),(744,518),D,2,.61);s.line(a,z,C,3,.85)
    txt(410,879,f'{abs(f[1]):.3f}°',55,C,'d','mm')
    txt(410,946,tr('傾きを42倍に拡大','Tilt exaggerated ×42'),28,D,'r','mm')
    data=rec['live']['frames']
    series=np.column_stack(((data[:,0]-40)*db['T']/3600,abs(data[:,1])))
    at=(lap-40)*db['T']/3600;hour=(stop-40)*db['T']/3600
    txt(1804,163,f'+ {int(at):02}:{int(at*60)%60:02}  h:m',34,WHT,'m','rm')
    graph(860,343,935,333,0,4,0,.5,[(series,C)],at,[0,1,2,3,4],[0,.1,.2,.3,.4,.5],.1,(hour,4),tr('太陽軸の傾き  (°)','Pointing error  (°)'),tr('外乱後の時間  (h)','Hours after push'))
    txt(864,781,tr('傾き ≤ 0.1°     回転の速さ ≤ 0.0001°/s','Tilt ≤ 0.1°     Turning rate ≤ 0.0001°/s'),32,D,'r')
    txt(861,884,tr('約2時間38分で基準内に','Settled in about 2 h 38 min'),54,C,'s',a=k,mw=938)
    txt(862,952,tr('この試験では80周まで維持','Stayed within both limits through orbit 80'),29,D,'r',a=k)
def steer(r,t,u,b):
    if u<b+.12:
        m=(1253,580,344);track=(344*1837.4/1737.4,1.,0.,1.)
        r.start(t,moon=m,track=track,key=(-1.,0,.08),sun=(181,568,64),penumbra=.9,longitude=.084+.024*u,shift=(100+37*u,47))
        title(8,'SENSING','目標とのずれをどう知るか','How can the sail tell where it is?')
        lap=.11+.68*sat((u-.05)/(b+.07))
        p=s.tail(m,track,pi+tau*lap,t,ln=.22)
        for j,(v,label) in enumerate(zip(rec['live']['events'][40][:2],[tr('影に入る','Entry'),tr('影を出る','Exit')])):
            point=s.orbitpos(m,track,pi+tau*(v-40));k=ease(lap,v-40-.06,v-40)
            s.dot(point,9,B,k);s.line(point,(1571,point[1]),B,2,k);txt(1600,point[1],label,35,B,'s',a=k)
        txt(1730,577,tr('月の影','Shadow'),34,B,'r','mm')
        txt(95,887,tr('影の出入りと太陽側の通過時刻','Eclipse timing and sunward crossing'),38,WHT,'s')
        txt(97,963,tr('同期した理想時計を仮定','Assumes an ideal synchronized clock'),31,D,'r')
    else:
        space(r,t,u,.67)
        title(8,'LIGHT ROUTING','出影後の配光','Heating the mirrors after eclipse')
        v=(u-b-.12)/(.88-b);ev=rec['live']['events'][40];lap=ev[1]+.22*v;f=frame(lap)
        normal(r,t,(1324,581),316,(.76-.47*v,.21,1),-.25+.56*v,f)
        txt(100,311,tr('外乱後、最初の出影','First exit after the push'),37,D,'r')
        for i,(share,col) in enumerate([(ev[2],G),(100-ev[2],B)]):
            y=466+188*i
            txt(100,y,'AB'[i],48,col,'d')
            txt(686,y,f'{share:.1f}%',61,col,'d','rm')
            ui.rounded_rectangle((99,y+56,683,y+71),7,color(F,.62))
            ui.rounded_rectangle((99,y+56,99+584*share/100,y+71),7,color(col))
        txt(99,865,tr('鱗の開き','Mirror angles'),34,D,'r')
        txt(97,943,f'{f[4]:.1f}°   /   {f[5]:.1f}°',52,WHT,'d')
def feedback(r,t,u,b):
    space(r,t,u,.56)
    title(9,'ORBIT CONTROL','観測を続ける意味','Why fresh observations matter')
    at=40+40*ease(u,.075,.79)
    curves=[]
    for mode,c in [('replay',G),('live',C)]:
        p=rec[mode]['profile']
        curves.append((p[:,[0,3]],c))
    graph(164,352,995,488,40,80,0,850,curves,at,[40,50,60,70,80],[0,200,400,600,800],50,(70,80),
          tr('各周の最大速度差  (mm/s)','Peak speed error per orbit  (mm/s)'),tr('経過周回','Completed orbits'))
    txt(1260,300,tr('最終10周の最大値','Peak in the last 10 orbits'),34,D,'r',mw=558)
    for i,(key,c,ja,en) in enumerate([('replay',G,'配光を再生','Replay'),('live',C,'観測して更新','Live feedback')]):
        y=421+211*i;rule(1260,y-59,1812)
        s.dot((1273,y),8,c);txt(1301,y,tr(ja,en),37,c)
        a=ease(u,.22+i*.36,.33+i*.36)
        txt(1259,y+87,f"{rec[key]['q']['peakV']:.2f}",65,WHT,'d',a=a)
        txt(1812,y+91,'mm/s',35,D,'r','rm',a)
    rule(1260,785,1812)
    txt(1260,849,tr('速度差の上限','Speed limit'),30,D,'r')
    txt(1812,849,'50 mm/s',39,WHT,'d','rm')
    txt(1260,939,tr('更新時の最大位置差  83.58 m','Live peak position error   83.58 m'),31,C,'s',a=ease(u,.70,.82),mw=550)

def trials(r,t,u,b):
    space(r,t,u)
    title(10,'SCENARIO TEST','別の32条件で試す','Thirty-two more tests')
    txt(96,279,tr('変えた条件','What varied'),32,D,'r')
    for i,label in enumerate([tr('傾きと回転','Tilt and spin'),tr('外乱の方向と時刻','Push direction and timing'),tr('部品の位置誤差','Assembly errors')]):
        k=ease(u,i*.10,.12+i*.10)
        s.dot((115,391+i*91),7,C,k)
        txt(145,391+i*91,label,37,WHT,'s',a=k,mw=585)
    txt(99,758,tr('姿勢','Pointing'),33,D,'r')
    txt(99,855,'32 / 32',65,B,'d',a=ease(u,b-.04,b+.12))
    txt(452,758,tr('姿勢と軌道','Both tests'),33,D,'r')
    txt(452,855,'30 / 32',65,C,'d',a=ease(u,.74,.88))
    k=ease(u,b,b+.32)
    txt(904,283,tr('受光網 24 mm   /   1点が1条件','24 mm mesh offset    /    One dot per case'),32,D,'r',mw=904)
    for i,v in enumerate(stats['baseline']):
        x=941+(i%8)*117;y=419+(i//8)*115;on=v['both']=='true';a=ease(u,.08+i*.008,.16+i*.008)
        s.dot((x,y),37,B,.74*a,True,2)
        s.dot((x,y),29,C if on else RED,k)
        if not on:
            s.line((x-10,y-10),(x+10,y+10),'#1c2028',4,k)
            s.line((x+10,y-10),(x-10,y+10),'#1c2028',4,k)
    txt(887,887,tr('2件で速度差が上限を超過','Two speed errors exceeded the limit'),34,RED,'s',a=k)
    txt(97,992,tr('最終10周の軌道基準    位置差 1 km 以下   /   速度差 50 mm/s 以下','Last 10 orbits    /    Position error ≤ 1 km    /    Speed error ≤ 50 mm/s'),28,D,'r')
def memory(r,t,u,b):
    space(r,t,u,.7)
    title(11,'TWO ROLES OF HEAT','熱が担う二つの役割','Heat plays two different roles')
    normal(r,t,(407+55*u,578),253,(.96,.28-.16*u,.8-.39*u),-.24+.43*u,frame(40.78+.36*u))
    txt(932,295,tr('網の応答を残し、軌道用の記憶だけを比較','Keep the mesh response unchanged'),36,WHT,'s',mw=895)
    txt(937,386,tr('姿勢と軌道の両方に合格','Passed both tests'),30,D,'r')
    for i,(key,label) in enumerate([('baseline',tr('記憶を読む','Read memory')),('silent',tr('記憶を読まない','Ignore memory'))]):
        y=496+174*i;k=ease(u,.06+i*b,.20+i*b)
        txt(939,y,label,37,D,'s',a=k)
        txt(1803,y,'30 / 32',46,C,'d','rm',k)
        for j,v in enumerate(stats[key]):
            x=943+27*j
            ui.rounded_rectangle((x,y+51,x+18,y+83),4,color(C if v['both']=='true' else RED,k))
    k=ease(u,.74,.84)
    rule(937,821,1806,k)
    txt(936,893,tr('合格した条件は同じ','The same cases passed'),47,G,'s',a=k,mw=867)
    txt(97,990,tr('前回の位置推定値と理想時計は両方の条件で使用','Both runs retain the previous position estimate and the ideal clock'),27,D,'r')
def limits(r,t,u,b):
    space(r,t,u,.62)
    title(12,'LIMITS','まだ戻せないもの','Two limits of the design')
    s.line((809,280),(809,940),F,2,.5)
    txt(96,297,tr('軸まわりの回転','Roll about the Sun axis'),38,WHT,'s')
    normal(r,t,(421,594),200,(.12,.16,1.),math.radians(1),frame(.85+.33*u))
    arc=[(421+243*cos(a),594+243*sin(a)) for a in np.linspace(-.88,1.32,65)]
    s.path(arc,G,3);s.arrow(arc[-2],arc[-1],G,1,3,21)
    txt(425,899,tr('初期 1°   →   残り 1°','Start 1°    →    End 1°'),42,G,'s','mm')
    k=ease(u,b-.14,b+.03)
    txt(930,293,tr('速度外乱だけの長期試験','Longer run, speed change only'),38,WHT,'s',a=k,mw=878)
    if k>.01:
        v=80+80*ease(u,b-.04,.86)
        p=rec['long']['profile']
        graph(989,433,796,306,80,160,0,80,[(p[:,[0,3]],G)],v,[80,100,120,140,160],[0,25,50,75],50,(150,160),tr('各周の最大速度差  (mm/s)','Peak speed error per orbit  (mm/s)'),tr('経過周回','Completed orbits'))
        txt(954,898,tr('最終10周の最大値','Peak in last 10 orbits'),33,D,'r',a=ease(u,.75,.86))
        txt(1789,898,'73.05 mm/s',45,RED,'d','rm',ease(u,.75,.86))
    txt(97,992,tr('別々の試験  /  速度差の上限 50 mm/s','Separate tests    /    Speed limit 50 mm/s'),28,D,'r')
def end(r,t,u,b):
    a=smooth(u)
    r.start(t,moon=(1599+60*u,1872+120*u,1188),sun=(1700-148*u,212+85*u,59),key=(-.71,.42,-.46),shift=(76*u,57*u),longitude=.084+.021*u)
    normal(r,t,(1330+91*a,534-43*u),311-185*a,(.94,.24-.48*u,.54+.88*u),-.39+.83*a,frame(.83+.39*u))
    txt(102,171,'L U N A   6 0      /      1 0 6',33,C,'d')
    txt(96,298,tr('実物の網で試す','The next experiment'),65,WHT,'s',mw=914)
    k=ease(u,b,b+.08)
    txt(100,444,tr('理想化した時計とセンサー','Ideal clock and sensors'),39,D,'r',a=1-ease(u,b-.09,b))
    txt(100,522,tr('材料の応答は仮説','Material response assumed'),39,D,'r',a=1-ease(u,b-.09,b))
    txt(97,478,'0.288 mm',104,C,'d',a=k)
    txt(102,604,tr('受光中心の最大移動量','Largest pressure-center shift'),42,WHT,'s',a=k,mw=862)
    txt(102,685,tr('24 mm案  /  公称応答の32条件','24 mm design   /   32 nominal-response cases'),31,D,'r',a=k,mw=846)
    rule(102,820,813)
    txt(103,889,tr('数値モデルによる予測   /   実機未検証','Simulation prediction    /    Hardware untested'),32,D,'r',mw=877)
    txt(103,989,'SPACE SLIME MOLD      +      BODY STUDY',25,C,'d')
def draw(r,index,j,shots):
    global ui
    ui=s.ui=r.ui
    a=shots[index];u=j/(a['n']-1);t=(a['start']+j)/30
    globals()[a['key']](r,t,u,a['second']/a['n'])
def check(r,shots,ed):
    tile=(600,338);sheet=Image.new('RGB',(3*tile[0],math.ceil(len(shots)/3)*tile[1]))
    for i,a in enumerate(shots):
        draw(r,i,int((a['n']-1)*ed),shots)
        pic=Image.frombytes('RGBA',(W,H),r.read()).transpose(Image.Transpose.FLIP_TOP_BOTTOM).convert('RGB')
        sheet.paste(pic.resize(tile,Image.Resampling.LANCZOS),((i%3)*tile[0],(i//3)*tile[1]))
    sheet.save(work/f'check-{lang}-{ed:.2f}.jpg',quality=94)
def movie(r,shots):
    dest=work/(lang+'-video.mp4')
    args=['ffmpeg','-hide_banner','-loglevel','error','-nostdin','-y','-f','rawvideo','-pix_fmt','rgba','-s','1920x1080','-r','30','-i','pipe:0',
       '-vf','vflip,scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p',
       '-an','-c:v','h264_nvenc','-preset','p6','-tune','hq','-rc','vbr','-cq','19','-b:v','4800k','-maxrate','12M','-bufsize','22M','-g','60','-bf','3',
       '-profile:v','high','-level:v','4.1','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709',str(dest)]
    enc=sp.Popen(args,stdin=sp.PIPE)
    prev=None;beg=time.time();cv2.setNumThreads(2)
    frames=sum(q['n'] for q in shots)
    try:
        for i,a in enumerate(shots):
            print(lang,a['key'],a['n'],round(time.time()-beg,1),flush=True)
            split=math.ceil((a['n']-1)*(a['second']/a['n']+.12))
            for j in range(a['n']):
                f=a['start']+j;draw(r,i,j,shots)
                raw=r.read(smooth(f/26)*smooth((frames-f-1)/55))
                x=j-split if a['key']=='steer' and j>=split else j
                if x<12 and prev is not None:
                    alpha=smooth((x+1)/12)
                    raw=cv2.addWeighted(prev,1-alpha,np.frombuffer(raw,dtype=np.uint8),alpha,0.)
                enc.stdin.write(raw)
                if j==a['n']-1 or (a['key']=='steer' and j==split-1):prev=np.frombuffer(raw,dtype=np.uint8)
                if f%60==0:glfw.poll_events()
    finally:
        enc.stdin.close();code=enc.wait()
    if code:raise RuntimeError(code)
    print('frames',frames,'seconds',round(time.time()-beg,1))
    mux(lang)
def mux(lang):
    code={'en':'eng','ja':'jpn'}[lang]
    dest=here/('LUNA60-Body106-'+lang.upper()+'.mp4')
    sp.run(['ffmpeg','-nostdin','-loglevel','error','-y','-i',str(work/(lang+'-video.mp4')),'-i',str(work/(lang+'.m4a')),'-i',str(work/(lang+'.ffmeta')),
       '-map','0:v:0','-map','1:a:0','-map_chapters','2','-metadata','title='+tr('宇宙モジホコリ 106｜光で姿勢を戻す身体','Space Slime Mold 106 | A sail that steadies itself'),
       '-metadata:s:a:0','language='+code,'-c','copy','-movflags','+faststart',str(dest)],check=True)
if __name__=='__main__':
    lang=sys.argv[1];shots=json.loads((work/(lang+'.json')).read_text(encoding='utf8'))
    if 'mux' in sys.argv:mux(lang);sys.exit()
    r=ren.Render()
    try:
        if 'check' in sys.argv:
            for u in (float(i) for i in sys.argv[3:]):check(r,shots,u)
        else:movie(r,shots)
    finally:r.close()
