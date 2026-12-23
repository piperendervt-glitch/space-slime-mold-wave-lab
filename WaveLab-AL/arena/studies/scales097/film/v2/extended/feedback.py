"""Bilingual, self-contained video export of LUNA 60, Phase 097 feedback study.
The encoded picture contains labels, never the narration transcript.
"""
from pathlib import Path
import sys, json, csv, math, subprocess as sp, time, argparse, os
from functools import lru_cache
from math import pi, cos, sin
import cv2, numpy as np
from PIL import Image,ImageFont,ImageDraw,ImageColor
import optics, timing, scores, orientation
sys.path.append(str(Path(__file__).resolve().parents[4]/'body106'/'film'/'extended'))
import concepts
import render as ren
from render import W,H,glfw,sat,smooth,mix
from OpenGL.GL import *
here=Path(__file__).resolve().parent
work=here.parents[6]/'verify-sun097'/'feedback-extended'
qa=work/'qa'
qa.mkdir(parents=True,exist_ok=True)

FPS=30
C='#68efd3';B='#8acfff';G='#ffc275';D='#b4cadc';WHT='#f2f8fd';LINE='#476179';RED='#ff9a83';NAV='#0c1e31'
story=json.loads((here/'story.json').read_text(encoding='utf8'))
cards={z[0]:z[1:] for z in csv.reader((here/'cards.tsv').read_text(encoding='utf8').splitlines(),delimiter='\t') if z}
assert list(cards)==[s['shot'] for s in story]
assert all(len(v)==8 for v in cards.values())
raw=json.loads((work/'sample.json').read_text())
rows={(r['mode'],r['offset'],r['dv']):r for r in raw['rows']}
def case(mode='live',offset=2000,dv=1):return rows[mode,offset,dv]
traces={k:np.array(row['trace']) for k,row in rows.items() if 'trace' in row}
def trace(mode='live',offset=2000,dv=1):return traces[mode,offset,dv]
modes=('held','replay','live')
colors=(B,G,C)
def names():return (tr('途中で固定','Frozen'),tr('記録再生','Replay'),tr('観測して更新','Live feedback'))
def staircase(which):
 s=case(which)
 points=[(40,s['before'][3])]
 for ev in s['events'][40:]:points.extend([(ev['lap'],points[-1][1]),(ev['lap'],ev['u'])])
 points.append((80,points[-1][1]))
 return np.array(points)
data={key:staircase(key) for key in modes}
assert len(rows)==48 and sum(x['pass'] for x in rows.values() if x['mode']=='live' and x['dv'])==6
assert round(case()['peak'],2)==105.41 and round(case()['speed']/10,2)==6.47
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
def sky(r,t,u):
 r.start(t,moon=(2510-u*44,1830,1020),key=(-.74,.46,-.1),shift=(2.6*t,15*u),dim=.68,haze=.67,longitude=.072+.024*u)
def legend(x,y,labels):
 for j,(col,lab) in enumerate(labels):
  line([(x,y+56*j),(x+47,y+56*j)],col,6);text(x+68,y+56*j,lab,32,col,mw=536)
def label_main(i,u,head):
 n=sum('chapter' in z for z in story[:i+1])
 text(98,77,'LUNA 60    /    097',28,C,'d')
 line([(341,62),(341,91)],LINE,2)
 text(373,77,tr('数値シミュレーション','NUMERICAL SIMULATION'),25,D,'s')
 text(1820,77,str(n).zfill(2)+'  /  17',24,D,'m','r')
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
  optics.draw(r,t,1-u if end else u,'hero',ja)
  text(102,140,'L U N A    6 0      /      0 9 7',34,C,'d')
  if end:
   text(96,256,head,67,WHT,'b',mw=820)
   for j,w in enumerate(lst):text(102,418+93*j,w,46,[G,B,C][j],'s',k=fade(u,.06+j*.185,.17+j*.185),mw=750)
   text(104,881,tr('数値計算による予測  /  実機未検証','Simulation prediction   /   Hardware untested'),32,D,mw=905)
  else:
   text(98,278,a,46,D,'s')
   for j,w in enumerate([tr('光でずれに','The Feedback'),tr('気づく帆','Test')]):
    text(90,414+127*j,w,111,WHT if j==0 else C,'b',k=fade(u,.018+j*.064,.15+j*.064),mw=820)
   line([(102,675),(691,675)],C,3)
   text(101,755,b,41,WHT,mw=748);text(102,914,c,33,D)
  return
 if key in ('orbit','cycle','flat','blind'):
  orbitview(r,t,u,'orbit' if key=='orbit' else 'flight')
 else:sky(r,t,u)
 label_main(i,u,head)
 p=fade(u,.06,.92)
 laps=tr('月を回った周数','Orbits completed')
 def footer(s,col=D,y=945):text(1280,y,s,28,col,'s','m',mw=990)
 def split_bar(y,val,ratio=1.):
  v=810+930*val/100
  line([(810,y),(v,y)],G,35,ratio);line([(v,y),(1740,y)],B,35,ratio)
  line([(v,y-34),(v,y+34)],WHT,3,ratio)
  text(810,y+72,f'A   {val:.1f}%',35,G,'d',k=ratio)
  text(1740,y+72,f'B   {100-val:.1f}%',35,B,'d','r',ratio)
 def compare_bars(values,labels,cols,unit,scale,limit,caption):
  text(805,310,caption,36,WHT,mw=975)
  n=len(values); spacing=454/n
  for h,(z,lab,col) in enumerate(zip(values,labels,cols)):
   y=430+spacing*h;v=fade(u,.025+.16*h,.37+.16*h)
   text(805,y-46,lab,33,col,mw=557)
   text(1760,y-46,f'{z:,.2f} '+unit,38,WHT,'d','r',fade(v,.32,.96))
   line([(805,y),(1760,y)],LINE,17,.56)
   line([(805,y),(805+955*v*z/scale,y)],col,17)
   if v>.02:circ((805+955*v*z/scale,y),11,col)
  x=805+955*limit/scale
  dash((x,378),(x,860),D,2,.85,23);text(max(909,x),896,tr('上限  ','Limit   ')+f'{limit:,} '+unit,30,D,'s','m')
 if key in ('fork','sensors','midpoint','estimate','unit','heater','shadowbody','cycle','vectors','clone','range','grid','assume','lab'):steps(lst,u)
 else:default(lst,u)
 if key in ('body','web','split','heater','mirrors','bounce','balance','shadowbody','lab'):
  optics.draw(r,t,u,key,ja)
  if key in ('mirrors','heater','shadowbody'):
   footer(tr('第 4 周   /   2 km 後方から出発','Orbit 4   /   Started 2 km behind'))
 elif key in ('fork','offset','vectors','range','resolution'):orientation.draw(ui,key,u,ja)
 elif key=='runner':concepts.draw(ui,key,u,ja)
 elif key in ('sensors','eclipse','midpoint','align','estimate','unit','clone','kick','delay'):timing.draw(ui,key,u,ja)
 elif key in ('grid','scores','bounds','long','drift','step'):scores.draw(ui,key,u,ja)
 elif key in ('rule','rulesplit'):
  params=case('live',2000 if key=='rule' else -2000,0)
  text(812,324,tr('出発時','At launch'),32,D)
  split_bar(410,52)
  arrow((1275,508),(1275,613),D,k=fade(u,.06,.27))
  text(812,651,tr('最初に影を出たあと','After the first shadow exit'),32,D)
  split_bar(730,mix(52.,params['events'][0]['u'],fade(u,.17,.65)))
  footer(tr('A と B に送る熱の割合','Share of heating power sent to A and B'))
 elif key=='window':
  for row,(j0,j1) in enumerate([(0,80),(70,80)]):
   y=420+row*311
   s=80 if row==0 else 10
   f=fade(u,.04+row*.4,.44+row*.45)
   text(812,y-80,[tr('飛行全体','Entire flight'),tr('採点区間を拡大','Scoring window in detail')][row],35,WHT)
   for j in range(s):
    x=812+940*j/s;d=940/s
    col=LINE if j+j0<70 else C
    ui.rounded_rectangle((x,y,x+d-(3 if row else 2),y+62),radius=2,fill=ink(col,.32+.68*sat(s*f-j)))
    if row:text(x+d/2,y+31,str(j+71),29,NAV,'d','m',fade(f,j/10,(j+1)/10))
   for v in ([0,20,40,60,70,80] if not row else [70,80]):
    text(812+940*(v-j0)/s,y+103,str(v),29,D,'d','m')
  for x,X in [(812+940*70/80,812),(1752,1752)]:dash((x,551),(X,705),C,2,.42,29)
  footer(laps)
 elif key=='criteria':
  for j,(cap,v,unit) in enumerate([(tr('位置の差','Position error'),'1 km','1,000 m'),(tr('速度の差','Velocity error'),'5 cm/s','50 mm/s')]):
   x=1032+j*507; y=555;col=[C,G][j];f=fade(u,.05+.3*j,.42+.32*j)
   circ((x,y),196,LINE,.6,3)
   ui.arc((x-196,y-196,x+196,y+196),-90,-90+360*f,ink(col),8)
   text(x,y-72,cap,34,D,'s','m');text(x,y+6,v,62,col,'d','m',f);text(x,y+86,unit,28,D,'d','m',f)
  footer(tr('両方の上限を同時に守る','Both limits must hold throughout'),D,862)
 elif key in ('baseline','tuned'):
  mode='fixed' if key=='baseline' else 'live'
  vals=[case(mode,v,0)['peak'] for v in [2000,-2000]]
  compare_bars(vals,[tr('前方から','From ahead'),tr('後方から','From behind')],[G,B],'m',2750 if mode=='fixed' else 1150,1000,tr('最終 10 周の最大距離','Peak distance in the final ten orbits'))
  if mode=='live':footer(tr('最大速度差    3.50  /  4.33 cm/s','Peak velocity errors    3.50  /  4.33 cm/s'),C)
 elif key=='repeat':
  chart(878,365,881,410,[0,20,40,60,80],[0,500,1000,1500,2000,2500],[(trace('live',2000,0)[:,0:2],C)],80*fade(u,.04,.62),tr('目標までの距離  (m)','Distance to target  (m)'),laps)
  pts=trace('replay',2000,0)[:,0:2]
  for idx,(x,y) in enumerate(pts[::240]):
   if x<=80*fade(u,.34,.91):circ((878+x*881/80,775-y*410/2500),9,G,1,3)
  legend(877,857,[(C,tr('観測して更新','Live feedback')),(G,tr('記録再生','Replay'))])
 elif key in ('held','replay','live','history'):
  h=key=='history';show=modes if h else [key]
  arr=[(data[q],colors[modes.index(q)]) for q in show]
  chart(833,360,927,382,[40,50,60,70,80],[40,55,70,85,100],arr,40+40*p,tr('A 側に配分する割合  (%)','Heating power sent to A  (%)'),laps)
  for j,mode in enumerate(modes):
   if mode in show:
    x=833+310*j
    line([(x,900),(x+35,900)],colors[j],6);text(x+53,900,names()[j],30,colors[j],mw=236)
  if not h:footer(tr('加速を与えた場合の配光  /  前方から出発','Light split in the boost trial   /   Start ahead'))
 elif key=='decision':
  left,right=82.,90.
  X=lambda q:825+927*(q-left)/(right-left)
  first=case()['before'][3]
  dash((X(first),350),(X(first),822),D,2,.65,24)
  for j,mode in enumerate(modes):
   y=407+j*162;col=colors[j]
   g=fade(u,.03+.22*j,.32+.22*j)
   v=case(mode)['events'][40]['u']
   text(825,y-53,names()[j],33,col)
   text(1751,y-53,f'{v:.2f}%',39,col,'d','r',g)
   line([(X(left),y),(X(right),y)],LINE,4)
   mark((X(mix(first,v,g)),y),col,u*2)
  for j in range(82,91,2):text(X(j),830,str(j)+'%',28,D,'d','m')
  footer(tr('A 側に配る割合  /  表示範囲 82〜90%','Group A share   /   Scale spans 82 to 90%'))

 elif key=='chase':
  X=lambda q:1280+q*473/1500
  lap=40+40*p
  text(1280,305,f'{lap:.1f}'+tr(' 周',' orbits'),40,WHT,'s','m')
  for x,txt in [(813,tr('遅れ','Behind')),(1745,tr('先行','Ahead'))]:text(x,305,txt,33,D,'s','m')
  dash((1280,359),(1280,828),WHT,3,.8,27)
  for j,q in enumerate(modes):
   pts=trace(q)[::48];y=450+j*152;col=colors[j];val=at(pts,lap)[6]
   line([(807,y),(1753,y)],LINE,3)
   text(811,y-52,names()[j],31,col)
   text(1747,y-52,f'{val:+,.0f} m',37,col,'d','r')
   line([(1280,y),(X(val),y)],col,7,.5);mark((X(val),y),col,u*3)
  for z in range(-1500,1501,500):text(X(z),848,f'{z:,}',26,D,'d','m')
  footer(tr('目標に対する進行方向のずれ  (m)','Along-track offset relative to the target  (m)'))
 elif key in ('distance','behind','compare'):
  offset=-2000 if key=='behind' else 2000
  speed=key=='compare'
  vals=[case(q,offset)['speed']/10 if speed else case(q,offset)['peak'] for q in modes]
  caption=tr('最終10周の最大速度差','Peak velocity error over the final ten orbits') if speed else tr('最終10周の最大距離','Peak distance over the final ten orbits')
  compare_bars(vals,names(),colors,'cm/s' if speed else 'm',130 if speed else 2500 if offset<0 else 1550,5 if speed else 1000,caption)
 elif key in ('speed','rewind','peaks'):
  offset=-2000 if key=='peaks' else 2000
  row=case('live',offset)
  samples=trace('live',offset)
  xy=samples[samples[:,0]>=70,0:3:2]/[1,10]
  hit=row['speedLap']
  xy=np.insert(xy,np.searchsorted(xy[:,0],hit),[hit,row['speed']/10],axis=0)
  x=80+(hit-80)*fade(u,.09,.74) if key=='rewind' else 70+10*fade(u,0,.68)
  chart(832,362,921,400,[70,72,74,76,78,80],[0,1,2,3,4,5,6,7],[(xy,C)],80 if key=='rewind' else x,tr('速度の差  (cm/s)','Velocity error  (cm/s)'),laps,limits=[5])
  value=at(xy,x)[1]
  cursor=832+921*(x-70)/10;cy=762-400*value/7
  line([(cursor,362),(cursor,762)],D,2,.63)
  mark((cursor,cy),RED if value>5 else C,u*2)
  text(833,857,f'{x:.2f}'+tr(' 周',' orbits')+f'    /    {value:.2f} cm/s',32,RED if value>5 else WHT,'s',mw=558)
  if key=='peaks' and u>.45:mark((832+921*(hit-70)/10,762-400*row['speed']/70),RED,u)
  footer(tr('破線は速度差の上限  5 cm/s','Dashed line   /   5 cm/s limit'),D,932)
 elif key=='assume':
  optics.draw(r,t,1-u,'body',ja)
  footer(tr('設計のイメージ  /  実機未検証','Concept illustration   /   Hardware untested'))
 elif key not in ('orbit','cycle','flat','blind'):raise ValueError(key)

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
 dest=here/f'Space-Slime-Mold-Feedback-Extended-{lang.upper()}.mp4'
 base=work/lang
 shots=json.loads((work/(lang+'.json')).read_text(encoding='utf8'))
 count=sum(q['n'] for q in shots)
 def info(p):return json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-show_chapters','-of','json',str(p)],encoding='utf8'))
 assert int(info(vid)['streams'][0]['nb_frames'])==count
 sp.run(['ffmpeg','-nostdin','-v','error','-y','-i',str(vid),'-i',str(base.with_suffix('.m4a')),'-i',str(base.with_suffix('.ffmeta')),'-map','0:v:0','-map','1:a:0','-map_chapters','2','-metadata','title='+tr('光でずれに気づく帆｜宇宙モジホコリ 097','The Feedback Test | Space Slime Mold 097'),'-metadata:s:a:0','language='+code,'-metadata:s:v:0','language='+code,'-c','copy','-movflags','+faststart',str(dest)],check=True)
 obj=info(dest)
 assert len(obj['chapters'])==17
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
