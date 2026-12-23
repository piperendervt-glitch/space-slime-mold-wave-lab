"""Bilingual, self-contained video export of LUNA 60, study 107.
The encoded picture contains labels, never the narration transcript.
"""
from pathlib import Path
import sys, json, csv, math, subprocess as sp, time, argparse, os
from functools import lru_cache
from math import pi, cos, sin
import cv2, numpy as np
from PIL import Image,ImageFont,ImageDraw,ImageColor
import craft107 as craft, micro107 as micro, analogies
import render as ren
from render import W,H,glfw,sat,smooth,mix
from OpenGL.GL import *
here=Path(__file__).resolve().parent
work=here.parents[4]/'verify-sun097'/'mesh107-film'
qa=work/'qa'
ren.Organism=craft.Craft107
FPS=30
C='#68efd3';B='#8acfff';G='#ffc275';D='#b4cadc';WHT='#f2f8fd';LINE='#476179';RED='#ff9a83';NAV='#0c1e31'
story=json.loads((here/'story.json').read_text(encoding='utf8'))
cards={z[0]:z[1:] for z in csv.reader((here/'cards.tsv').read_text(encoding='utf8').splitlines(),delimiter='\t') if z}
assert list(cards)==[s['shot'] for s in story]
def rows(file):return list(csv.DictReader((here.parent/(file+'.csv')).open(encoding='utf8')))
def table(file):return np.loadtxt(here.parent/(file+'.csv'),delimiter=',',skiprows=1)
bench=table('reversal-C')
trace=table('trace-C')
orbs=table('orbits-C')
figures=json.loads((work/'figures.json').read_text())
long=np.array(figures['spin160']);hold=np.array(figures['hold'])
stress=[x for x in rows('stress-C') if x['name']=='active']
ablation={k:[x for x in rows('ablation') if x['name']==k] for k in ('uncoupledC','adjusted')}
assert len(stress)==64 and sum(x['both']=='true' for x in stress)==59
assert [sum(x['aligned']=='true' for x in rows_) for rows_ in ablation.values()]==[28,63]
assert [x['id'] for x in ablation['adjusted']]==[x['id'] for x in stress]
fit=rows('fit')
SHOTS={s['shot']:i for i,s in enumerate(story)}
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
def data(sec):
 a=at(bench,sec)
 return dict(angle=1 if sec<5400 else -1,lit=True,travel=a[7]*.001,tP=a[5],tM=a[6],center=a[8],tilt=0)
def flight(lap):
 a=at(trace,lap)
 return dict(angle=a[25],tilt=-a[25],travel=a[24],tP=a[22],tM=a[23],center=a[20],lit=a[14]>.5,angles=tuple(np.degrees(a[9:11])))
def sky(r,t,u):
 r.start(t,moon=(2510-u*44,1830,1020),key=(-.74,.46,-.1),shift=(2.6*t,15*u),dim=.68,haze=.67,longitude=.072+.024*u)
def legend(x,y,labels):
 for j,(col,lab) in enumerate(labels):
  line([(x,y+56*j),(x+47,y+56*j)],col,6);text(x+68,y+56*j,lab,32,col,mw=536)
def label_main(i,u,head):
 n=sum('chapter' in z for z in story[:i+1])
 text(98,77,'LUNA 60    /    107',28,C,'d')
 line([(341,62),(341,91)],LINE,2)
 text(373,77,tr('数値シミュレーション','NUMERICAL SIMULATION'),25,D,'s')
 text(1820,77,str(n).zfill(2)+'  /  13',24,D,'m','r')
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
def grid(cases,field,n,u,which=''):
 # Each square is one actual trial, ordered by seed and ID.
 count=sum(x[field]=='true' for x in cases)
 for i,case in enumerate(cases):
  col=i%8;row=i//8;x=989+80*col;y=274+78*row
  k=fade(u,.015+.52*i/64,.136+.52*i/64)
  color=C if case[field]=='true' else RED
  ui.rounded_rectangle((x,y,x+58,y+56),8,fill=ink(color,.12+.79*k),outline=ink(color,.88),width=2)
  if not case[field]=='true' and k>.5:
   line([(x+19,y+19),(x+39,y+39)],NAV,4)
   line([(x+19,y+39),(x+39,y+19)],NAV,4)
 text(1300,931,tr('1 マスが 1 回の飛行','Each square is one flight'),30,D,'s','m')
 return count
def swing(u):
 for i,sign in enumerate([1,-1]):
  x0=1008+i*544;y0=321;rad=335
  def pt(a):return x0+sin(a)*rad,y0+cos(a)*rad
  s=u*2.25;v=.36+sign*.265*smooth(u)
  a=-v*cos(s*pi);p=pt(a)
  line([(x0-99,y0-24),(x0+99,y0-24)],D,7);circ((x0,y0),12,C,1,3)
  arc=[pt(x) for x in np.linspace(-v,v,90)]
  line(arc,LINE,4,.74)
  line([(x0,y0),p],D,7)
  color=G if sign==1 else C
  circ(p,38,color);circ(p,26,NAV,.85);circ((p[0]-8,p[1]-9),9,WHT,.7)
  direction=sign*(1 if sin(pi*s)>0 else -1)
  arrow((p[0]-direction*160,p[1]),(p[0]-direction*51,p[1]),color,7,24,1-abs(cos(s*pi))**6)
  text(x0,784,tr('揺れを大きく','More swing') if sign==1 else tr('揺れを小さく','Less swing'),38,color,'s','m')

def draw(r,m,i,u,t):
 global ui,canvas
 canvas=r.overlay;ui=r.ui
 key=story[i]['shot'];head,*lst=cards[key][(0 if ja else 1)::2];a,b,c=lst
 k=fade(u,.11,.25)
 if key in ('hero','outro'):
  end=key=='outro'
  r.start(t,moon=(1430-160*u,2130+30*u,1290),sun=(1780-32*u,147+15*u,43),key=(-.26,.66,-.55),shift=(80*u,18*u),longitude=.018+.05*u)
  p=craft.draw(r,t,1-u if end else u,'hero',data(2000))
  text(102,140,'L U N A    6 0      /      1 0 7',34,C,'d')
  if end:
   text(96,256,head,67,WHT,'b',mw=804)
   for j,w in enumerate(lst):text(102,418+93*j,w,46,[G,B,C][j],'s',k=fade(u,.06+j*.185,.17+j*.185),mw=750)
   text(104,881,tr('数値計算による予測  /  実機未検証','Simulation prediction   /   Hardware untested'),32,D,mw=905)
  else:
   text(98,278,a,46,D,'s')
   for j,w in enumerate([tr('光を記憶する','A sail that'),tr('小さな帆','remembers light')]):
    text(90,414+127*j,w,111,WHT if j==0 else C,'b',k=fade(u,.018+j*.064,.15+j*.064),mw=820)
   line([(102,675),(691,675)],C,3)
   text(101,755,b,41,WHT,mw=748);text(102,914,c,33,D)
  return
 if key in ('orbit','flight','clock'):orbitview(r,t,u,key)
 else:sky(r,t,u)
 label_main(i,u,head)
 if key in ('orbit','flight','clock'):
  if key=='clock':steps(lst,u)
  else:
   group(101,351,a,b)
   text(101,557,tr('1 周  約 118 分','One orbit   118 min') if key=='flight' else tr('月周回軌道','Lunar orbit'),39,WHT)
   text(101,689,c if key=='flight' else tr('説明用の軌道図','Orbit shown schematically'),31,D,mw=612)
 elif key in ('light','door','split','thermal','interpret'):
  analogies.draw(ui,'thermal' if key=='interpret' else key,u,ja)
  if key=='split':default(lst,u)
  else:steps(lst,u)
 elif key in ('body','explode','mesh','centroid','leverage','balance','network','blind'):
  tag={'body':'body','explode':'explode','mesh':'mesh','centroid':'centroid','leverage':'centroid','balance':'centroid','network':'mesh','blind':'body'}[key]
  sec=3400 if key in ('body','explode','mesh','blind') else 5398*fade(u,.04,.78)
  if key in ('leverage','balance'):sec=9000*fade(u,.02,.92)
  d=data(sec)
  p=craft.draw(r,t,u,tag,d)
  if key in ('body','network','balance','leverage'):steps(lst,u)
  if key=='body':
   for pt,j in [('foil',0),('mesh',1)]:mark(p[pt],[G,C][j],u)
  elif key=='explode':
   default(lst,u)
   call(p['foil'],815,285,tr('反射鱗','Reflective scales'),G,fade(u,.25,.44))
   call(p['mesh'],1764,833,tr('受光網','Rear mesh'),C,fade(u,.45,.63))
  elif key in ('mesh','network'):
   if key=='mesh':default(lst,u)
   for j,h in enumerate(['Ym','Zp','Zm','Yp']):
    x,y=p[h];v=fade(u,.04+.107*j,.16+.107*j)
    circ((x,y),36+9*pulse(u),C,v,3)
    circ((x,y),25,G,v*.6,2)
   if key=='mesh':
    x,y=p['Yp'];circ((x,y),44+52*fade(u,.63,1),G,fade(u,.45,.65),4)
  elif key=='blind':
   default(lst,u);q=p['body'];x,y=q
   arc=[(x+340*cos(v),y+221*sin(v)) for v in np.linspace(-1.35,2.05+1.5*u,87)]
   line(arc,G,5);arrow(arc[-2],arc[-1],G,5,23)
  else:
   if key=='centroid':
    group(101,365,a,f"{d['center']:+.3f} mm",G,sz=78)
    text(101,578,b,36,D,mw=580);text(101,727,c,36,C,mw=612)
   else:text(98,898,tr('受光中心の移動  ×30','Pressure center shift   ×30'),29,D)
   dotcp(p,2*u)
   for h,sign in [('Yp',1),('Ym',-1)]:
    x,y=p[h];f=d['travel']*sign/.07
    circ((x,y),39+f*17,G if f>0 else B,.77,5)
 elif key in ('unit','slit','warm','bend','gate','port','memory','fabricate','test','prediction'):
  sec=0 if key in ('unit','slit','fabricate') else fade(u,.06,.84)*4900
  if key=='memory':sec=5400+2400*u
  if key=='prediction':sec=5030+1400*fade(u,.08,.92)
  tag={'unit':'unit','slit':'slit','warm':'slit','bend':'bend','gate':'unit','port':'gate','memory':'unit','fabricate':'slit','test':'unit','prediction':'unit'}[key]
  d=data(sec)
  if key in ('unit','fabricate'):d['angle']=0.
  p=m.draw(r,t,u,tag,d)
  if key in ('gate','test','memory'):steps(lst,u)
  elif key=='slit':
   for y,word,val,color in [(319,a,'42.7%',B),(540,b,'57.3%',G)]:group(101,y,word,val,color,sz=70)
   text(101,813,c,32,D,mw=570)
  elif key=='warm':
   group(101,362,a,f"{d['tP']-d['tM']:.1f} °C",G)
   text(101,574,c,36,D);text(101,708,tr('時間を早送り','Time compressed'),30,B)
  else:default(lst,u)
  if key in ['slit','warm','unit']:
   for pt,x,word,clr in [('minus',758,tr('左','Left'),B),('plus',1795,tr('右','Right'),G)]:
    call(p[pt],x,829,word,clr,fade(u,.27,.47))
   if key=='unit':call(p['slit'],1790,314,tr('開口','Opening'),G)
  if key in ['gate','port','test','prediction']:
   mark(p['blade'],C,2*u)
   if key=='port':call(p['gate'],1755,330,tr('透過窓','Window'),B,k)
   if key=='prediction':
    text(1256,924,('+' if sec<5400 else '−')+'1°',40,G if sec<5400 else B,'d','m')
  if key=='bend':
   text(101,881,tr('曲がり方は模式表示','Curvature shown schematically'),30,B,mw=581)
  if key=='fabricate':
   x,y=p['slit'];circ((x,y),64,G,k,3);dash((x-46,y),(x+46,y),WHT,2,1,9)
 elif key=='travel':
  for j,(title,val,col,s) in enumerate([(a,.06461,B,'0.065 mm'),(b,.25025,C,'0.250 mm')]):
   y=355+j*271;f=fade(u,.06+.336*j,.39+.336*j)
   text(106,y,title,44,WHT,mw=565);text(104,y+104,s,64,col,'d',k=f)
   line([(824,y+63),(1761,y+63)],LINE,3)
   X=824+val/.3*937*f
   if X>827:ui.rounded_rectangle((824,y+37,X,y+90),9,fill=ink(col))
  for j in range(4):
   x=824+937*j/3;line([(x,307),(x,787)],D,1,.48);text(x,823,f'{j/10:.1f}',34,D,'d','m')
  text(1764,894,'mm',28,D,'s','r');text(104,909,c,33,D)
 elif key in ('switch','reversal','zero'):
  sec={'switch':5350*fade(u,.04,.94),'reversal':5040+660*fade(u,.12,.76),'zero':5700+565*fade(u,.04,.88)}[key]
  d=data(sec)
  if key=='switch':
   default(lst,u);pts=bench[:,[0,8]].copy();pts[:,0]/=60
   chart(860,364,890,390,[0,45,90,135,180],[-.3,0,.3],[(pts,C)],sec/60,tr('網の受光中心  (mm)','Pressure center   (mm)'),tr('経過時間  (分)','Elapsed time   (min)'),flag=90)
  else:
   if key=='reversal':
    group(101,329,a,'+1°' if sec<5400 else '−1°',G if sec<5400 else B)
    group(101,578,b,f"{d['center']:+.3f} mm",C,sz=70)
    text(101,855,c,30,D)
   else:
    delta=max(0,min(576,round(sec-5400)));group(102,333,a if delta<576 else tr('中央を通過','Center crossing'),f'{delta//60:02d} : {delta%60:02d}',B)
    text(102,601,b,51,G,k=fade(sec,5965,5990),mw=600)
    text(103,734,c,32,D,k=fade(sec,5965,5990),mw=609)
   p=craft.draw(r,t,u,'centroid',d);dotcp(p,u)
   for h,f in [('Yp',1),('Ym',-1)]:
    pos=p[h];circ(pos,42,G if d['angle']*f>0 else B,.9,4)
   text(1260,948,tr('受光中心の移動  ×30','Pressure center shift   ×30'),28,D,'s','m')
 elif key=='fit':
  default(lst,u)
  for n,v in enumerate(fit):
   x=806+56*round(float(v['pair'])*100);y=329+42*round((1.1-float(v['capMJ']))/.05)
   err=float(v['rmse_um']);f=fade(u,.012+.45*((x-806)/896+(y-329)/504)*.5,.148+.45*((x-806)/896+(y-329)/504)*.5)
   ui.rounded_rectangle((x,y,x+44,y+31),5,fill=ink(C if err<26 else B,.073+f*.9*math.exp(-err/43)))
   if n==0:sel=x,y
  x,y=sel;ui.rounded_rectangle((x-5,y-5,x+49,y+36),5,outline=ink(G,fade(u,.56,.72)),width=4)
  text(805,280,tr('13 通りの熱容量','13 values of heat capacity'),32,D)
  text(1747,901,tr('17 通りの左右結合','17 heat bridge strengths'),32,D,'s','r')
  text(101,874,tr('明るいほど目標に近い','Brighter means closer to target'),30,C)
 elif key=='target':
  default(lst,u);p=hold.copy();p[:,0]/=60;v=hold.copy();v[:,1]=.25*(1-np.exp(-hold[:,0]/840));v[:,0]/=60
  chart(842,365,902,380,[0,15,30,45,60],[0,.1,.2,.3],[(v,G),(p,C)],60*fade(u,.03,.87),tr('受光中心の移動  (mm)','Pressure center shift   (mm)'),tr('時間  (分)','Time   (min)'))
  legend(842,866,[(G,tr('目標','Target')),(C,tr('設計 C  /  ほぼ重なる','Design C   /   near overlap'))])
 elif key=='damping':
  steps(lst,u);swing(u)

 elif key in ('phase','kick'):
  lap=40+u*3.4 if key=='phase' else 39.82+.78*fade(u,.15,.94)
  d=flight(lap);p=craft.draw(r,t,u,'attitude',d)
  if key=='kick':
   default(lst,u)
   if lap>=40:
    v=fade(lap,40,40.04)*(1-fade(lap,40.15,40.48))
    arrow((760,500),(1016,500),G,8,24,v);circ(p['body'],80+130*fade(lap,40,40.35),G,v,4)
   text(1260,882,tr('周回  ','Orbit  ')+f'{lap:.2f}',35,C,'d','m')
  else:steps(lst,u)
  text(104,914,tr('傾きを 15 倍に拡大','Tilt magnified 15×'),28,D)
 elif key in ('settle','timing'):
  v=40+8*fade(u,.02,.92) if key=='settle' else 48
  f=flight(v);g=trace[:,[0,25]].copy();g[:,1]*=-1
  if key=='settle':
   group(102,337,a,f"{f['tilt']:+.3f}°",C,sz=80)
   text(101,596,b,36,D,mw=551);text(102,700,c,32,B,mw=545)
  else:default(lst,u)
  chart(821,339,938,455,[40,42,44,46,48],[-.4,-.2,0,.2,.4],[(g,C)],v,tr('傾き  (°)','Signed tilt   (°)'),tr('周回数','Orbits'),limits=[.1,-.1],shade=(44.055,48) if key=='timing' else None)
  text(819,887,tr('破線  ±0.1°','Dashed lines   ±0.1°'),28,D)
 elif key=='locked':
  v=80*fade(u,.01,.78)
  legend(100,394,[(C,a),(G,b)]);text(100,637,c,38,D,mw=561)
  chart(824,354,925,431,[0,20,40,60,80],[0,2,4,6],[(orbs[:,[0,4]],G),(orbs[:,[0,1]],C)],v,tr('1 周ごとの最大傾き  (°)','Peak tilt in each orbit   (°)'),tr('周回数','Orbits'),flag=40)
  text(822,882,tr('外乱は 40 周後','Disturbance at orbit 40'),28,G)
 elif key=='criteria':
  default(lst,u)
  labels=[(tr('太陽方向への傾き','Tilt from Sun alignment'),'0.1°'),(tr('傾きの速さ','Tilt rate'),'0.0001°/s'),(tr('位置のずれ','Position error'),'1 km'),(tr('速度のずれ','Velocity error'),'50 mm/s')]
  for j,(label,val) in enumerate(labels):
   y=340+j*145;v=fade(u,j*.17,j*.17+.16)
   line([(824,y+66),(1790,y+66)],LINE,2,v)
   text(823,y,label,38,D,k=v,mw=495)
   text(1796,y,'≤ '+val,52,C if j<2 else B,'d','r',v)
 elif key in ('results','tolerance','bridge'):
  if key=='results':
   grid(stress,'both',64,u)
   group(102,343,a,'64 / 64',B,fade(u,.13,.32))
   group(102,594,b,'59 / 64',C,fade(u,.52,.73))
   text(102,860,c,30,D,mw=570)
  else:
   cases=ablation['adjusted' if key=='bridge' else 'uncoupledC']
   grid(cases,'aligned',64,u);default(lst,u)
  text(1791,920,tr('×  未達','×  Miss'),29,RED,'s','r')
 elif key=='failures':
  steps(lst,u)
  vals=[float(x['peakV'])*.1 for x in stress if x['both']=='false']
  x0=896
  text(x0,284,tr('終盤の最大速度差  (cm/s)','Peak final velocity error   (cm/s)'),32,D)
  for j,v in enumerate(vals):
   y=380+104*j;end=x0+v*112*fade(u,.05+.075*j,.41+.075*j)
   if end>x0+3:ui.rounded_rectangle([x0,y-17,end,y+17],6,fill=ink(RED))
   text(x0-40,y,str(j+1).zfill(2),28,D,'m','r')
   text(end+19,y,f'{v:.2f}',34,WHT,'d',k=fade(u,.38+j*.075,.55+j*.075))
  dash((x0+560,318),(x0+560,855),WHT,3,.95,25)
  text(x0+560,894,tr('上限 5','Limit 5'),34,G,'s','m')
 elif key=='long':
  default(lst,u)
  chart(835,353,934,441,[80,100,120,140,160],[0,25,50,75,100],[(long[:,[0,3]],G)],80+80*fade(u,.04,.9),tr('1 周の最大速度差  (mm/s)','Peak velocity error per orbit   (mm/s)'),tr('周回数','Orbits'),limits=[50],shade=(150,160))
  text(835,890,tr('色の帯は最後の 10 周','Shaded area   Final 10 orbits'),28,C)
 else:raise ValueError(key)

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
 dest=here/f'LUNA60-Mesh107-{lang.upper()}.mp4'
 base=work/lang
 shots=json.loads((work/(lang+'.json')).read_text(encoding='utf8'))
 count=sum(q['n'] for q in shots)
 def info(p):return json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-show_chapters','-of','json',str(p)],encoding='utf8'))
 assert int(info(vid)['streams'][0]['nb_frames'])==count
 sp.run(['ffmpeg','-nostdin','-v','error','-y','-i',str(vid),'-i',str(base.with_suffix('.m4a')),'-i',str(base.with_suffix('.ffmeta')),'-map','0:v:0','-map','1:a:0','-map_chapters','2','-metadata','title='+tr('光を記憶する小さな帆｜宇宙モジホコリ 107','A Sail That Remembers Light | Space Slime Mold 107'),'-metadata:s:a:0','language='+code,'-metadata:s:v:0','language='+code,'-c','copy','-movflags','+faststart',str(dest)],check=True)
 obj=info(dest)
 assert len(obj['chapters'])==13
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
 r=ren.Render();m=micro.Micro()
 try:
  if opt.mode=='check':check(r,m,opt.lang,opt.at,[x-1 for x in opt.only] if opt.only else list(range(len(story))))
  elif opt.mode=='movie':movie(r,m,opt.lang,vid)
  else:movie(r,m,opt.lang,work/'bench.mp4',110)
 finally:r.close()
