"""Bilingual, self-contained video export of LUNA 60, study 106.
The encoded picture contains labels, never the narration transcript.
"""
from pathlib import Path
import sys, json, csv, math, subprocess as sp, time, argparse, os
from functools import lru_cache
from math import pi, cos, sin
import cv2, numpy as np
from PIL import Image,ImageFont,ImageDraw,ImageColor
import vehicle as craft, concepts, insights, evidence
import render as ren
from render import W,H,glfw,sat,smooth,mix
from OpenGL.GL import *
here=Path(__file__).resolve().parent
work=here.parents[5]/'verify-sun097'/'body106-extended'
qa=work/'qa'
qa.mkdir(parents=True,exist_ok=True)
ren.Organism=craft.Vehicle
FPS=30
C='#68efd3';B='#8acfff';G='#ffc275';D='#b4cadc';WHT='#f2f8fd';LINE='#476179';RED='#ff9a83';NAV='#0c1e31'
story=json.loads((here/'story.json').read_text(encoding='utf8'))
cards={z[0]:z[1:] for z in csv.reader((here/'cards.tsv').read_text(encoding='utf8').splitlines(),delimiter='\t') if z}
assert list(cards)==[s['shot'] for s in story]
assert all(len(v)==8 for v in cards.values())
telemetry=json.loads((work/'telemetry.json').read_text())
rows=telemetry['rows']
traces={k:np.array(q['frames']) for k,q in rows.items() if q['frames']}
profiles={k:np.array(q['profile']) for k,q in rows.items()}
events={k:np.array(q['events']) for k,q in rows.items()}
with (here.parents[1]/'stress.csv').open(encoding='utf-8-sig') as f:
 trials=[r for r in csv.DictReader(f) if r['L_mm']=='24' and r['name']=='baseline']
assert len(trials)==32
maxcp=max(float(o['shiftMax']) for o in trials)
assert round(maxcp,3)==.288 and abs(rows['live']['q']['lastBad']-41.343)<.001
tau=np.arange(0,3601,5)
curve=np.c_[tau/60,100*np.exp(-tau/1100)]
for key in ('live','locked','replay'):
 trace=traces[key]
 assert np.all(np.diff(trace[:,0])>0)
ja=True
@lru_cache(None)
def rgb(col):return ImageColor.getrgb(col)
def ink(col,k=1):return (*rgb(col),round(255*sat(k)))
def tr(j,e):return j if ja else e
def fade(v,l=0,h=1):return smooth((v-l)/(h-l))
def pulse(u):return .5-.5*cos(2*pi*u)
@lru_cache(300)
def font(sz,kind,j):
 f=('YuGothB.ttc' if kind!='r' else 'YuGothM.ttc') if j else {'s':'seguisb.ttf','b':'segoeuib.ttf','d':'bahnschrift.ttf','m':'consola.ttf','r':'segoeui.ttf'}[kind]
 return ImageFont.truetype('C:/Windows/Fonts/'+f,sz)
@lru_cache(1600)
def glyph(text,size,c,kind,mw):
 if kind=='d' and any(x in text for x in '→≤−'):kind='s'
 j=any(0x3000<=ord(v)<=0x9fff or ord(v)>=0xff00 for v in text)
 face=font(size,kind,j)
 w=face.getlength(text)
 if mw and w>mw:face=font(max(18,int(size*mw/w)),kind,j)
 l,t,r,b=face.getbbox(text,anchor='lm')
 im=Image.new('RGBA',(r-l+12,b-t+12))
 dr=ImageDraw.Draw(im)
 dr.text((7-l,8-t),text,font=face,anchor='lm',fill=(0,6,15,210),stroke_width=2,stroke_fill=(0,5,15,112))
 dr.text((5-l,5-t),text,font=face,anchor='lm',fill=ink(c))
 return im,l-5,t-5,round(face.getlength(text))
def text(x,y,txt,sz=36,c=WHT,kind='s',align='l',k=1,mw=0):
 if k<.004 or not txt:return
 im,l,t,w=glyph(str(txt),sz,c,kind,mw)
 off={'l':0,'m':.5,'r':1}[align]
 if k<.998:
  im=im.copy();im.putalpha(im.getchannel('A').point(lambda a:a*k))
 # Alpha-composite to avoid clearing chart strokes under text.
 canvas.alpha_composite(im,(round(x+l-w*off),round(y+t)))
def line(points,c=C,w=3,k=1):
 ui.line(points,fill=ink(c,k),width=w,joint='curve')
def circ(p,r,c,k=1,stroke=0):
 x,y=p;box=(x-r,y-r,x+r,y+r)
 if stroke:ui.ellipse(box,outline=ink(c,k),width=stroke)
 else:ui.ellipse(box,fill=ink(c,k))
def arrow(a,b,c,w=4,size=14,k=1):
 x,y=a;X,Y=b;d=math.atan2(Y-y,X-x);dx=cos(d)*size;dy=sin(d)*size
 line([a,(X-.72*dx,Y-.72*dy)],c,w,k)
 ui.polygon([b,(X-dx+.5*dy,Y-dy-.5*dx),(X-dx-.5*dy,Y-dy+.5*dx)],fill=ink(c,k))
def dash(a,b,c,w=2,k=.7,n=24):
 for j in range(n):
  line([(mix(a[0],b[0],v),mix(a[1],b[1],v)) for v in (j/n,(j+.55)/n)],c,w,k)
def mark(p,col=C,u=0):
 circ(p,22+12*pulse(u),col,.42,2);circ(p,10,col);circ(p,4,WHT)
def call(p,x,y,label,c=C,k=1):
 if k<=.01:return
 corner=(x+50 if x<p[0] else x-50,y)
 line([p,corner,(x,y)],c,2,k);circ(p,7,c,k);circ(p,3,WHT,k)
 text(x,y-28,label,30,c,'s','l' if x<p[0] else 'r',k,390)
def at(table,x):
 i=np.clip(np.searchsorted(table[:,0],x),1,len(table)-1)
 a,b=table[i-1],table[i]
 return a+(b-a)*sat((x-a[0])/(b[0]-a[0]))
def flight(lap,name='live'):
 tab=traces[name]
 f=at(tab,lap)
 i=np.clip(np.searchsorted(tab[:,0],lap,side='right')-1,0,len(tab)-1)
 lit=bool(tab[i,8])
 return dict(tilt=f[1],cp=f[3] if lit else 0,lit=lit,angles=f[4:6],temps=f[6:8],split=tab[i,9])
def sky(r,t,u):
 r.start(t,moon=(2510-u*44,1830,1020),key=(-.74,.46,-.1),shift=(2.6*t,15*u),dim=.68,haze=.67,longitude=.072+.024*u)
def legend(x,y,labels):
 for j,(col,lab) in enumerate(labels):
  line([(x,y+56*j),(x+47,y+56*j)],col,6);text(x+68,y+56*j,lab,32,col,mw=536)
def label_main(i,u,head):
 n=sum('chapter' in z for z in story[:i+1])
 text(98,77,'LUNA 60    /    106',28,C,'d')
 line([(341,62),(341,91)],LINE,2)
 text(373,77,tr('数値シミュレーション','NUMERICAL SIMULATION'),25,D,'s')
 text(1820,77,str(n).zfill(2)+'  /  16',24,D,'m','r')
 text(94,168,head,60,WHT,'b',mw=1700)
 line([(98,1000),(1821,1000)],LINE,2,.48)
 line([(98,1000),(98+1723*(i+u)/len(story),1000)],C,3,.9)
def group(x,y,label,val,co=C,k=1,sz=83,w=595):
 text(x,y,label,34,D,'s',k=k,mw=w)
 text(x-4,y+94,val,sz,co,'d',k=k,mw=w)
def default(l,u):
 a,b,c=l
 group(101,404,a,b,C,1,83)
 line([(101,618),(662,618)],LINE,2)
 text(101,698,c,36,D,k=fade(u,.19,.36),mw=593)
def steps(l,u,cols=(WHT,C,G)):
 for j,a in enumerate(l):
  k=fade(u,.017+.255*j,.15+.255*j)
  y=383+j*167
  text(100,y,str(j+1).zfill(2),30,cols[j],'m',k=k)
  text(168,y,a,41,cols[j],k=k,mw=522)
  if j<2:line([(116,y+42),(116,y+124)],LINE,2,k)
def dotcp(p,u):
 x,y=p['mesh'];X,Y=p['cp']
 line([(x-15,y),(x+15,y)],WHT,3);line([(x,y-15),(x,y+15)],WHT,3)
 if abs(X-x)>3:line([(x,y),(X,Y)],G,3)
 mark((X,Y),G,u)
def chart(x,y,w,h,xs,ys,arr,cut,unit='',xlabel='',limits=None,shade=None,flag=None,precision=2):
 X=lambda v:x+w*(v-xs[0])/(xs[-1]-xs[0]);Y=lambda v:y+h-h*(v-ys[0])/(ys[-1]-ys[0])
 if shade:ui.rectangle([X(shade[0]),y,X(shade[1]),y+h],ink('#1c5650',.44))
 for v in ys:
  line([(x,Y(v)),(x+w,Y(v))],D if v==0 else LINE,2,.51);text(x-21,Y(v),str(v),27,D,'d','r')
 for v in xs:
  line([(X(v),y),(X(v),y+h)],LINE,1,.55);text(X(v),y+h+37,str(v),27,D,'d','m')
 if unit:text(x,y-51,unit,30,D)
 if xlabel:text(x+w,y+h+94,xlabel,29,D,'r','r')
 for lim in limits or []:dash((x,Y(lim)),(x+w,Y(lim)),WHT,2,.77,35)
 if flag:dash((X(flag),y),(X(flag),y+h),G,3,.85,17)
 for points,col in arr:
  z=points[(points[:,0]>=xs[0]) & (points[:,0]<=min(xs[-1],cut))]
  if len(z)==0:continue
  if cut<points[-1,0] and cut>z[-1,0]:z=np.vstack([z,at(points,cut)])
  if len(z)>1400:z=np.vstack([z[::math.ceil(len(z)/1400)],z[-1]])
  ps=list(zip(X(z[:,0]),Y(np.clip(z[:,1],ys[0],ys[-1]))))
  if len(ps)>1:line(ps,col,5)
  circ(ps[-1],9,col);circ(ps[-1],4,WHT)
def orbitview(r,t,u,shot):
 x,y=1280,563
 a=2*pi*(.54+.48*u) if shot=='orbit' else 2*pi*(.86+1.32*u)
 radius=444;R=radius*1737.4/1837.4;axis=.967
 r.start(t,moon=(x,y,R),sun=(320,840,47) if shot=='orbit' else (-1,-1,-1),key=(-.85,.10,.14),track=(radius,axis,0,1),shift=(24*u,4*u),penumbra=.58 if shot=='clock' else .0,longitude=.014+.066*u)
 pos=(x+radius*cos(a),y-axis*radius*sin(a));mark(pos,C,2*u)
 for k in range(1,44):
  v=a-.007*k;circ((x+radius*cos(v),y-axis*radius*sin(v)),4,C,.86*(1-k/44))
 if shot=='clock':
  text(1755,542,tr('月の影','Shadow'),31,B,'s','m',mw=185)

def draw(r,m,i,u,t):
 global ui,canvas
 canvas=r.overlay;ui=r.ui
 key=story[i]['shot'];head,*lst=cards[key][(0 if ja else 1)::2];a,b,c=lst
 k=fade(u,.11,.25)
 if key in ('hero','outro'):
  end=key=='outro'
  r.start(t,moon=(1430-160*u,2130+30*u,1290),sun=(1780-32*u,147+15*u,43),key=(-.26,.66,-.55),shift=(80*u,18*u),longitude=.018+.05*u)
  p=craft.draw(r,t,1-u if end else u,'hero',flight(42.145))
  text(102,140,'L U N A    6 0      /      1 0 6',34,C,'d')
  if end:
   text(96,256,head,67,WHT,'b',mw=804)
   for j,w in enumerate(lst):text(102,418+93*j,w,46,[G,B,C][j],'s',k=fade(u,.06+j*.185,.17+j*.185),mw=750)
   text(104,881,tr('数値計算による予測  /  実機未検証','Simulation prediction   /   Hardware untested'),32,D,mw=905)
  else:
   text(98,278,a,46,D,'s')
   for j,w in enumerate([tr('光で姿勢を','A sail that'),tr('戻す身体','steadies itself')]):
    text(90,414+127*j,w,111,WHT if j==0 else C,'b',k=fade(u,.018+j*.064,.15+j*.064),mw=820)
   line([(102,675),(691,675)],C,3)
   text(101,755,b,41,WHT,mw=748);text(102,914,c,33,D)
  return
 # Each scene starts with a clean overlay over the lunar sky.
 if key in ('orbit','shadow','clock'):
  orbitview(r,t,u,{'shadow':'flight'}.get(key,key))
  if key=='clock':steps(lst,u)
  else:default(lst,u)
 else:sky(r,t,u)
 label_main(i,u,head)
 phase=fade(u,.03,.91)
 laps=tr('月を回った周数','Orbits completed')
 def footer(s,col=D):text(1280,947,s,28,col,'s','m',mw=980)
 def body(shot,x,mode='live'):
  return craft.draw(r,t,u,shot,flight(x,mode))
 if key in ('runner','inertia','vane','spring','mirror','hypothesis','map','eclipse','twoheat','test','matrix','fast','trials','score','miss','silent'):
  module=concepts if key in ('runner','inertia','vane','spring','mirror') else evidence if key in ('matrix','fast','trials','score','miss','silent') else insights
  module.draw(ui,key,u,ja)
  if key in ('spring','hypothesis','eclipse','test','trials'):steps(lst,u)
  else:default(lst,u)
  if key in ('hypothesis','map','eclipse','twoheat','test','spring'):
   footer(tr('仕組みを示す模式図','Schematic illustration'))
 elif key in ('body','challenge','trim','explode','ballast','mesh','scales','route','meaning','roll'):
  shot={'challenge':'body','trim':'ballast','meaning':'mesh','route':'scales'}.get(key,key)
  x=42.005+.235*u if key=='scales' else 41.7+.5*u if key=='route' else 42.18
  state=flight(x)
  if key=='roll':state['roll']=1.
  p=craft.draw(r,t,1-u if key in ('meaning','challenge','trim') else u,shot,state)
  if key in ('body','trim','meaning'):steps(lst,u)
  elif key=='challenge':
   group(100,370,'01    '+a,b,sz=53)
   line([(100,562),(645,562)],LINE,2)
   group(100,665,'02    '+tr('軌道','Orbit'),c,G,k,53)
  else:default(lst,u)
  if key=='explode':
   for j,(loc,name,col) in enumerate([('body',tr('鏡','Mirrors'),C),('front',tr('おもり','Weight'),G),('mesh',tr('網','Mesh'),B)]):
    if u>.075+j*.21 and (j==2 or u<.075+(j+1)*.21):
     mark(p[loc],col,u*4);footer(name,col)
     if loc=='front':mark(p['rear'],col,u*4)
  if key=='ballast':
   for loc in ('front','rear'):mark(p[loc],G,u)
   dash(p['front'],p['rear'],G,w=3)
  if key=='trim':
   mark(p['body'],C,2*u);footer(tr('緑の点が重心','Green marker   /   Center of mass'),C)
  if key=='mesh':
   footer(tr('受光網だけを拡大','Isolated view of the mesh'))
  if key=='route':
   split=state['split']
   for j,(name,f,col) in enumerate([('A',split,G),('B',100-split,B)]):
    text(985+570*j,953,f'{name}    {f:.1f} %',37,col,'d','m')
  if key=='scales':
   footer(tr('開き角','Opening angles')+('      A   %.1f°      B   %.1f°'%tuple(state['angles'])))
  if key=='roll':
   footer(tr('光の軸を中心とした回転  /  視点を移動','Roll about the sunlight axis   /   Moving camera'))
 elif key=='release':
  default(lst,u)
  # Schematic, angular separation enlarged, target and craft share a circular path.
  o=(1290,1280);radius=730
  P=lambda z:(o[0]+radius*sin(z),o[1]-radius*cos(z))
  x=-.49+.55*u
  for j in range(3):
   line([(o[0]+(radius+35*j)*sin(z),o[1]-(radius+35*j)*cos(z)) for z in np.linspace(-.73,.73,200)],LINE if j else D,2,.8 if not j else .32)
  p,q=P(x),P(x+.47)
  arrow(P(x-.09),p,C);arrow(P(x+.38),q,G)
  for pos,col,lab in [(p,C,tr('目標','Target')),(q,G,tr('帆','Sail'))]:
   mark(pos,col,u);text(pos[0],pos[1]+89,lab,38,col,'s','m')
  y=min(p[1],q[1])-86
  for v in (p,q):dash((v[0],y),(v[0],v[1]-32),D,n=10)
  line([(p[0],y),(q[0],y)],D,2);text((p[0]+q[0])/2,y-42,'2 km',44,WHT,'d','m')
  footer(tr('進行方向の間隔を拡大した模式図','Along-track gap enlarged for clarity'))
 elif key in ('center','response','question'):
  default(lst,u)
  lap={'center':.84+.38*phase,'response':40.70+.46*phase,'question':1.114}[key]
  state=flight(lap)
  if key=='question':state['cp']=maxcp*phase
  pp=craft.draw(r,t,u,'center',state);dotcp(pp,u)
  if key!='question':
   footer((tr('中心からの距離','Distance from center')+f"    {abs(state['cp']):.3f} mm"),G)
  else:footer(tr('変位の大きさを示す模式図','Illustration of the maximum displacement'),G)
 elif key=='delay':
  default(lst,u)
  v=60*phase
  chart(856,358,890,403,[0,15,30,45,60],[0,25,50,75,100],[(curve,G)],v,tr('残っている熱量  (%)','Stored heat remaining  (%)'),tr('経過時間  (分)','Time elapsed  (min)'),flag=1100/60)
  text(1180,898,tr('約18分後に 36.8%','36.8% after 18.3 minutes'),35,G,'s','m',k=fade(v,18,24))
 elif key in ('rock','timing','recovery'):
  if key=='timing':steps(lst,u)
  else:default(lst,u)
  if key=='rock':
   chart(841,366,917,393,[0,1,2,3,4],[-6,-3,0,3,6],[(traces['locked'][:,0:2],G)],4*phase,tr('傾き  (°)','Signed tilt  (°)'),laps)
  if key=='timing':
   tab=traces['live']
   for j,(col,sz,measure,unit) in enumerate([(C,1,1,tr('傾き  (°)','Signed tilt  (°)')),(G,.3,3,tr('網の受光中心  (mm)','Mesh pressure center  (mm)'))]):
    chart(847,328+329*j,907,180,[0,1,2,3],[-sz,0,sz],[(tab[:,[0,measure]],col)],3*phase,unit,laps if j else '')
   text(846,934,tr('月影では光圧なし','No light pressure in shadow'),28,D)
  if key=='recovery':
   tab=traces['live']
   chart(840,358,908,414,[40,41,42,43],[0,.1,.2,.3,.4,.5],[(np.c_[tab[:,0],np.abs(tab[:,1])],C)],40+3*phase,tr('傾きの大きさ  (°)','Tilt magnitude  (°)'),laps,limits=[.1],shade=(41.344,43))
   text(838,917,tr('緑の帯で角速度も基準内','Shaded region meets the rate limit too'),31,C)

 elif key in ('twins','first','steady','replay'):
  replay=key=='replay'
  lap={'twins':.255*phase,'first':.14+1.21*phase,'steady':.05+3.65*phase,'replay':40.707+3.5*phase}[key]
  for j,(label,col) in enumerate([(a,C),(b,G)]):
   x=515+j*890
   text(x,271,label,42,col,'s','m',mw=795)
   dash((x-320,555),(x+320,555),D,k=.47,n=34)
  states=flight(lap),flight(lap,'replay' if replay else 'locked')
  craft.draw_pair(r,t,u,*states,7.)
  for j,state in enumerate(states):
   if replay:
    val=f"A    {state['split']:.1f}%"
   else:
    val=f"{state['tilt']:+.2f}°"
    if val=='-0.00°':val='0.00°'
   text(515+890*j,853,val,52,[C,G][j],'d','m')
  if key=='first':
   for j,mode in enumerate(('live','locked')):
    f=rows[mode]['q']['first']
    text(515+890*j,925,c+'   '+f'{f:.2f}'+tr(' 周',' orbits'),30,D,'s','m',k=fade(lap,f,f+.055),mw=700)
  else:
   text(960,935,c+'     /     '+f'{lap:.2f}'+tr(' 周',' orbits'),32,D,'s','m')
  if not replay:text(960,864,tr('傾き 7倍','Tilt ×7'),29,D,'s','m')
  else:text(960,864,tr('A 側の配光','Share to A'),29,D,'s','m')
 elif key=='kick':
  default(lst,u)
  lap=39.982+.84*u
  dash((860,570),(1690,570),D,2,.5,36)
  body('attitude',lap)
  footer(tr('傾き 24 倍','Tilt ×24')+f'      /      {lap:.2f}'+tr(' 周',' orbits'),G)
 elif key=='update':
  steps(lst,u)
  split=events['live'][40:48,2]
  text(812,305,tr('出影後に始まる配光','Light split set at each shadow exit'),39,WHT)
  for i,v in enumerate(split):
   y=387+i*66;z=927+813*v*.01
   k=fade(u,.03+.10*i,.14+.10*i)
   text(875,y,str(i+41),30,D,'d','m',k)
   line([(927,y),(z,y)],G,32,k);line([(z,y),(1740,y)],B,32,k)
   text(1165,y-1,f'{v:.1f}%',26,WHT,'d','m',k)
  text(886,939,tr('周','Orbit'),27,D,'s','m');text(970,939,'A',35,G);text(1705,939,'B',35,B)
 elif key in ('schedule','velocity','distance','long'):
  default(lst,u)
  if key=='long':
   a=profiles['long']
   chart(837,344,911,392,[140,145,150,155,160],[0,2,4,6,8,10],[(a[:,[0,3]]/[1,10],G)],140+20*phase,tr('各周の最大速度差  (cm/s)','Peak velocity error per orbit  (cm/s)'),laps,limits=[5],shade=(150,160))
   text(842,849,tr('破線は上限の 5 cm/s','Dashed line   /   5 cm/s limit'),28,D)
  else:
   dat=[]
   for mode,col in [('replay',G),('live',C)]:
    if key=='schedule':
     a=events[mode][:,[1,2]]
     data=np.c_[np.repeat(a[:,0],2)[1:],np.repeat(a[:,1],2)[:-1]]
    else:
     idx=2 if key=='distance' else 3
     data=profiles[mode][:,[0,idx]]/[1,1 if idx==2 else 10]
    dat.append((data,col))
   if key=='schedule':
    xs=[40,50,60,70,80];ys=[40,50,60,70,80,90];unit=tr('配光  A  (%)','Share sent to A  (%)');lim=[]
   elif key=='velocity':
    xs=[71,74,77,80];ys=[0,20,40,60,80];unit=tr('各周の最大速度差  (cm/s)','Peak velocity error per orbit  (cm/s)');lim=[5]
   else:
    xs=[71,74,77,80];ys=[0,250,500,750,1000];unit=tr('各周の最大位置差  (m)','Peak position error per orbit  (m)');lim=[1000]
   chart(857,340,907,404,xs,ys,dat,mix(xs[0],xs[-1],phase),unit,laps,limits=lim)
   legend(855,846,[(C,tr('観測して更新','Updated in flight')),(G,tr('記録再生','Playback'))])
 elif key=='criteria':
  default(lst,u)
  for j,(name,lim) in enumerate([(tr('位置差','Position error'),'1 km'),(tr('速度差','Velocity error'),'5 cm/s'),(tr('太陽に対する傾き','Tilt to sunlight'),'0.1°'),(tr('軸の向きが変わる速さ','Pointing rate'),'0.0001°/s')]):
   y=363+146*j;k=fade(u,.02+.18*j,.15+.18*j);col=C if j<2 else G
   line([(820,y+70),(1760,y+70)],LINE,2,k);text(828,y,name,38,WHT,k=k,mw=512)
   text(1752,y,'≤ '+lim,54,col,'s','r',k,mw=360)
  footer(tr('姿勢の判定にロールは含めない','Roll excluded from the pointing test'))
 elif key not in ('orbit','shadow','clock'):raise ValueError(key)

def check(r,m,lang,ed,subset):
 tile=(462,260);sheet=Image.new('RGB',(4*tile[0],math.ceil(len(subset)/4)*tile[1]))
 for n,i in enumerate(subset):
  draw(r,m,i,ed,(i+ed)*11)
  im=Image.frombytes('RGBA',(W,H),r.read()).transpose(Image.Transpose.FLIP_TOP_BOTTOM).convert('RGB')
  if len(subset)<9:im.save(qa/f'{lang}-{i+1:02}-{ed:.2f}.png')
  sheet.paste(im.resize(tile,Image.Resampling.LANCZOS),((n%4)*tile[0],(n//4)*tile[1]))
 sheet.save(qa/f'check-{lang}-{ed:.2f}.jpg',quality=93)
def mux(lang,vid):
 code={'ja':'jpn','en':'eng'}[lang]
 dest=here/f'LUNA60-Body106-Extended-{lang.upper()}.mp4'
 base=work/lang
 shots=json.loads((work/(lang+'.json')).read_text(encoding='utf8'))
 count=sum(q['n'] for q in shots)
 def info(p):return json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-show_chapters','-of','json',str(p)],encoding='utf8'))
 assert int(info(vid)['streams'][0]['nb_frames'])==count
 sp.run(['ffmpeg','-nostdin','-v','error','-y','-i',str(vid),'-i',str(base.with_suffix('.m4a')),'-i',str(base.with_suffix('.ffmeta')),'-map','0:v:0','-map','1:a:0','-map_chapters','2','-metadata','title='+tr('光で姿勢を戻す身体｜宇宙モジホコリ 106','A Sail That Steadies Itself | Space Slime Mold 106'),'-metadata:s:a:0','language='+code,'-metadata:s:v:0','language='+code,'-c','copy','-movflags','+faststart',str(dest)],check=True)
 obj=info(dest)
 assert len(obj['chapters'])==16
 assert all(abs(float(x['duration'])-count/FPS)<.08 for x in obj['streams'][:2])
 print('MUX OK',dest.name,round(count/FPS,3),dest.stat().st_size,flush=True)

def movie(r,m,lang,vid,limit=0):
 shots=json.loads((work/(lang+'.json')).read_text(encoding='utf8'))
 total=sum(row['n'] for row in shots)
 cmd=['ffmpeg','-hide_banner','-v','error','-nostdin','-y','-f','rawvideo','-pix_fmt','rgba','-s','1920x1080','-r','30','-i','pipe:0',
  '-vf','vflip,scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p',
  '-an','-c:v','h264_nvenc','-preset','p5','-tune','hq','-rc','vbr','-cq','17','-b:v','7500k','-maxrate','17M','-bufsize','33M','-g','60','-bf','3','-profile:v','high','-level:v','4.1','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709',str(vid)]
 enc=sp.Popen(cmd,stdin=sp.PIPE)
 start=time.monotonic();prev=None
 try:
  for i,row in enumerate(shots):
   assert row['shot']==story[i]['shot']
   if limit and row['start']>=limit:break
   print(lang,i+1,row['shot'],row['start'],total,round(time.monotonic()-start,2),flush=True)
   for j in range(row['n']):
    idx=row['start']+j
    if limit and idx>=limit:break
    u=j/(row['n']-1);draw(r,m,i,u,idx/FPS)
    raw=r.read(fade(idx,0,29)*fade(total-1-idx,0,49))
    if j<10 and prev is not None:
     k=fade(j+1,0,10);raw=cv2.addWeighted(prev,1-k,np.frombuffer(raw,dtype=np.uint8),k,0)
    enc.stdin.write(raw)
    if j==row['n']-1:prev=np.frombuffer(raw,dtype=np.uint8)
    if not idx%90:glfw.poll_events()
 finally:
  enc.stdin.close();code=enc.wait()
 if code:raise RuntimeError(code)
 print('Video seconds spent',time.monotonic()-start,flush=True)
 if not limit:mux(lang,vid)
if __name__=='__main__':
 pa=argparse.ArgumentParser();pa.add_argument('lang',choices=['ja','en']);pa.add_argument('mode',choices=['check','movie','mux','benchmark'])
 pa.add_argument('--at',type=float,default=.72);pa.add_argument('--only',nargs='+',type=int)
 opt=pa.parse_args()
 ja=opt.lang=='ja';vid=work/(opt.lang+'-video.mp4')
 if opt.mode=='mux':mux(opt.lang,vid);sys.exit(0)
 cv2.setNumThreads(2)
 r=ren.Render();m=None
 try:
  if opt.mode=='check':check(r,m,opt.lang,opt.at,[x-1 for x in opt.only] if opt.only else list(range(len(story))))
  elif opt.mode=='movie':movie(r,m,opt.lang,vid)
  else:movie(r,m,opt.lang,work/'bench.mp4',110)
 finally:r.close()
