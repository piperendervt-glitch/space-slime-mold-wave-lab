"""Body 106 animated evidence panels. Every symbol uses a stored trial.
The order is the hold index from the simulation, numbered 01..32 on screen.
No trajectories or statistics are interpolated between different trials.
"""
import csv
import json
from functools import lru_cache
from math import pi, sin, cos, atan2
from pathlib import Path
from PIL import ImageFont,ImageColor

ROOT=Path(__file__).resolve().parents[2]
C='#68efd3';B='#8acfff';G='#ffc275';D='#b4cadc';WHT='#f2f8fd';LINE='#476179';RED='#ff9a83';NAV='#0c1e31'
EDGE='#274059'
FONTS=['C:/Windows/Fonts/seguisb.ttf','C:/Windows/Fonts/YuGothB.ttc','C:/Windows/Fonts/bahnschrift.ttf']

def _load(name):
    with (ROOT/(name+'.csv')).open(encoding='utf-8-sig',newline='') as f:
        return list(csv.DictReader(f))

def _group(rows,L,name,size):
    group=[row for row in rows if row['L_mm']==str(L) and row['name']==name]
    group.sort(key=lambda r:int(r['caseId'].split('_')[1]))
    assert [int(r['caseId'].split('_')[1]) for r in group]==list(range(size))
    for r in group:
        aligned=float(r['tailAxis'])<=.1 and float(r['tailRate'])<=.0001
        orbit=float(r['peakM'])<=1000 and float(r['peakV'])<=50
        assert aligned==(r['aligned']=='true') and orbit==(r['orbit']=='true')
        assert (aligned and orbit)==(r['both']=='true')
    return group

def _flags(rows,metric='both'):
    return [r[metric]=='true' for r in rows]

_STRESS=_load('stress')
_BASE,_LOCK,_OFF=[_group(_STRESS,24,s,32) for s in ('baseline','locked','silent')]
_CONTRAST=_load('contrast')
_TESTS={(L,k):_group(_CONTRAST,L,k,16) for L in (4,24) for k in ('gain0.02','gain0.12','quick')}
for L in (4,24):
    for k in ('gain0.02','gain0.12','quick'):
        g=_TESTS[L,k]
        assert all(float(r['railTau'])==(30 if k=='quick' else 1100) for r in g)
        assert all(float(r['rail'])==((.02 if L==4 else .12) if k=='quick' else float(k[4:])) for r in g)
for base,locked,off in zip(_BASE,_LOCK,_OFF):
    assert base['centerLock']==off['centerLock']=='false' and locked['centerLock']=='true'
    assert off['mode']=='sham' and base['mode']=='thermal'
    for col in ('at','err_um','offset','tilt','dv','kickSpin','rail','railTau'):
        assert base[col]==locked[col]==off[col]
assert _flags(_BASE)==_flags(_OFF)
_MISSES=[(i+1,float(r['peakV'])/10.) for i,r in enumerate(_BASE)
         if r['both']=='false' and float(r['peakV'])>50 and float(r['peakM'])<=1000 and r['aligned']=='true']
assert len(_MISSES)==2

@lru_cache(None)
def _font(size,face):
    return ImageFont.truetype(FONTS[face],size)

@lru_cache(None)
def _rgb(c):
    return ImageColor.getrgb(c)

def _mix(c,d,t):
    return tuple(round(a+(b-a)*t) for a,b in zip(_rgb(c),_rgb(d)))

def _ease(a,b,u):
    x=max(0.,min(1.,(u-a)/(b-a)))
    return x*x*(3.-2.*x)

def _ink(c,o):
    return c if o>=1. else (*_rgb(c),round(255*max(o,0.)))

def _txt(ui,x,y,s,size=32,color=WHT,anchor='lm',num=False,op=1.):
    if op<=0:return
    face=2 if num and '−' not in s else int(any(ord(ch)>12287 for ch in s))
    ui.text((round(x),round(y)),s,font=_font(size,face),fill=_ink(color,op),anchor=anchor)

def _line(ui,a,b,c=LINE,w=2):
    ui.line((a,b),fill=c,width=w)

def _disc(ui,x,y,r,c,outline=False,w=2):
    ui.ellipse((round(x-r),round(y-r),round(x+r),round(y+r)),
               outline=c if outline else None,fill=None if outline else c,width=w)

def _mark(ui,x,y,passed,f,r=10):
    """An empty outline is unshown data, a solid circle is a pass, an X is a miss."""
    _disc(ui,x,y,r,EDGE,True)
    if f<=0:return
    if passed:
        _disc(ui,x,y,r*(.38+.62*f),_mix(EDGE,C,f))
    else:
        s=.79*r*(.5+.5*f)
        for side in (-1,1):
            _line(ui,(x-s,y-side*s),(x+s,y+side*s),_mix(EDGE,RED,f),4 if r<12 else 5)

def _legend(ui,x,y,ja):
    _mark(ui,x,y,True,1.,9)
    _txt(ui,x+21,y,'合格' if ja else 'Pass',24,D)
    _mark(ui,x+126,y,False,1.,9)
    _txt(ui,x+148,y,'不合格' if ja else 'Miss',24,D)

def _matrix(ui,u,ja,fast):
    title=('姿勢と軌道の両方に合格した数' if ja else 'Flights passing both tests')
    _txt(ui,772,284,title,34)
    _legend(ui,1540,284,ja)
    _line(ui,(772,327),(1798,327))
    if fast:
        label='距離と応答係数' if ja else 'Distance and gain'
        headings=('1,100 秒','30 秒') if ja else ('1,100 s','30 s')
    else:
        label='重心からの距離' if ja else 'Mesh distance'
        headings=('弱い応答   0.02','強い応答   0.12') if ja else ('Weak   0.02','Strong   0.12')
    _txt(ui,778,380,label,28,D)
    for x,head in zip((1199,1594),headings):
        _txt(ui,x,380,head,32,B,'mm')
    _line(ui,(772,423),(1798,423),EDGE)
    _line(ui,(772,622),(1798,622),EDGE)
    _line(ui,(772,823),(1798,823),LINE)
    for i,L in enumerate((4,24)):
        y=510+200*i
        _txt(ui,778,y-(12 if fast else -8),str(L)+' mm',43,WHT,num=True)
        if fast:
            gain='0.02' if L==4 else '0.12'
            _txt(ui,780,y+39,('係数   ' if ja else 'Gain   ')+gain,26,D)
        for j,x in enumerate((1199,1594)):
            name=(('gain0.02' if L==4 else 'gain0.12') if j==0 else 'quick') if fast else ('gain0.02','gain0.12')[j]
            outcomes=_flags(_TESTS[L,name])
            start=.03+(.27*j+.08*i if fast else .22*i+.09*j)
            f=_ease(start,start+.16,u)
            _txt(ui,x,y-10,f'{sum(outcomes)} / 16',61,C if any(outcomes) else RED,'mm',True,f)
            for index,ok in enumerate(outcomes):
                lo=start+.012*index
                _mark(ui,x+(index-7.5)*20,y+53,ok,_ease(lo,lo+.1,u),7)
    if fast:
        note='各設計で熱が残る時間の目安だけを変更' if ja else 'Only the cooling time changed within each design.'
    else:
        note='各組み合わせで同じ16条件を試験' if ja else 'The same 16 flight conditions for each combination.'
    _txt(ui,778,869,note,27,D)

def _trials(ui,u,ja):
    _txt(ui,772,284,'初期の傾きの方向' if ja else 'Initial tilt direction',31)
    _txt(ui,1224,284,'外乱を加えた時点' if ja else 'Disturbance timing',31)
    _line(ui,(772,327),(1150,327))
    _line(ui,(1224,327),(1795,327))
    focus=min(31,int(32*_ease(.03,.94,u)))
    x0,y0=961,566
    for rad in (68,126,166):
        _disc(ui,x0,y0,rad,LINE if rad==166 else EDGE,True)
    for n in range(24):
        a=2*pi*n/24
        _line(ui,(x0+166*cos(a),y0+166*sin(a)),(x0+174*cos(a),y0+174*sin(a)),LINE,3)
    for i in [k for k in range(len(_BASE)) if k!=focus]+[focus]:
        r=_BASE[i]
        _,ry,rz=json.loads(r['tilt'])
        # For a near-axial initial state the transverse pointing error is
        # proportional to rotation-vector cross X, with Y right and Z up.
        a=atan2(ry,rz)
        f=_ease(.004*i,.004*i+.18,u)
        col=G if i==focus else _mix(EDGE,B,f)
        q=x0+151*cos(a),y0+151*sin(a)
        _line(ui,(x0+54*cos(a),y0+54*sin(a)),q,col,4 if i==focus else 2)
        _disc(ui,*q,8 if i==focus else 4,col)
    _txt(ui,x0,y0,'1°',45,WHT,'mm',True)
    _txt(ui,x0,797,('試験 ' if ja else 'Flight ')+f'{focus+1:02d} / 32',32,G,'mm')
    _txt(ui,1224,585,'おもりの取付位置の誤差' if ja else 'Weight placement error',30)
    _line(ui,(1224,627),(1795,627))
    for col,y,lo,hi,unit,marks in (
        ('at',419,15,50,'周' if ja else 'orbits',(15,25,35,45,50)),
        ('err_um',713,-1.,1.,'µm',(-1,0,1))):
        def axis(v):return 1248.+(v-lo)/(hi-lo)*514.
        _line(ui,(1248,y),(1762,y),LINE,3)
        for v in marks:
            _line(ui,(axis(v),y-12),(axis(v),y+12),LINE,2)
            _txt(ui,axis(v),y+39,str(v).replace('-','−'),23,D,'mm',True)
        for i,r in enumerate(_BASE):
            x=axis(float(r[col]))
            c=G if i==focus else _mix(EDGE,B,_ease(.004*i,.004*i+.18,u))
            _line(ui,(x,y-23),(x,y+1),c,3)
        x=axis(float(_BASE[focus][col]))
        _line(ui,(x,y-44),(x,y),G,4)
        _disc(ui,x,y-44,7,G)
        v=float(_BASE[focus][col])
        val=(f'{v:.2f}' if col=='at' else f'{v:+.2f}').replace('-','−')
        _txt(ui,1777,y+95,val+' '+unit,33,G,'rm')
    _line(ui,(772,842),(1795,842))
    _txt(ui,778,879,'金色の印は同じ試験の条件' if ja else 'Gold marks show one flight across all three views.',25,D)

def _score(ui,u,ja):
    _txt(ui,772,284,'メッシュの位置   24 mm' if ja else 'Mesh distance   24 mm',34)
    _legend(ui,1540,284,ja)
    _line(ui,(772,327),(1798,327))
    labels=('姿勢の安定','姿勢と軌道の両方','受圧中心を固定した場合の姿勢') if ja else (
            'Pointing','Pointing and orbit','Pointing with the pressure point locked')
    outcomes=(_flags(_BASE,'aligned'),_flags(_BASE),_flags(_LOCK,'aligned'))
    for i,(label,bits) in enumerate(zip(labels,outcomes)):
        y=392+177*i
        t=.015+i*.246
        _txt(ui,778,y,label,32,WHT)
        _txt(ui,1788,y,f'{sum(bits)} / 32',55,C if any(bits) else RED,'rm',True,_ease(t,t+.14,u))
        for j,b in enumerate(bits):
            _mark(ui,793+j*31.5,y+66,b,_ease(t+.006*j,t+.006*j+.091,u),10)
        if i!=2:_line(ui,(772,y+114),(1798,y+114),EDGE)
    _txt(ui,778,878,'各列は同じ試験条件' if ja else 'Each column shows the same flight conditions.',26,D)

def _miss(ui,u,ja):
    _txt(ui,772,284,'最後の10周での最大速度差' if ja else 'Peak velocity error over the final 10 orbits',33)
    _txt(ui,1790,284,'cm/s',32,D,'rm')
    _line(ui,(772,327),(1798,327))
    x0=974
    dx=128
    for k in range(7):
        x=x0+dx*k
        _line(ui,(x,424),(x,804),EDGE,2)
        _txt(ui,x,842,str(k),29,G if k==5 else D,'mm',True)
    limit=x0+5*dx
    _line(ui,(limit,420),(limit,804),G,4)
    _txt(ui,limit,379,'上限  5.0' if ja else 'Limit  5.0',30,G,'mm')
    for i,(case,peak) in enumerate(_MISSES):
        y=552+197*i
        _txt(ui,775,y,('試験 ' if ja else 'Flight ')+f'{case:02d}',32,WHT)
        x=x0+dx*peak
        _line(ui,(x0,y),(x,y),LINE,16)
        _line(ui,(x0,y),(limit,y),B,16)
        _line(ui,(limit,y),(x,y),RED,16)
        _line(ui,(limit,y-19),(limit,y+19),G,4)
        _disc(ui,x,y,14,RED)
        _disc(ui,x,y,6,NAV)
        f=_ease(.12+.31*i,.44+.31*i,u)
        if 0.<f<1.:
            _disc(ui,x,y,15+12*f,_ink(RED,1.-f),True,2)
        _txt(ui,x,y-65,f'{peak:.2f}',51,RED,'mm',True,_ease(.08+.33*i,.26+.33*i,u))

def _silent(ui,u,ja):
    _txt(ui,772,284,'軌道用の温度差を読み取るか' if ja else 'Reading the orbital heat stores',33)
    _legend(ui,1540,284,ja)
    _line(ui,(772,327),(1798,327))
    for i,(bits,label) in enumerate(zip((_flags(_BASE),_flags(_OFF)),(
            ('読み取りあり' if ja else 'Readout on'),('読み取りなし' if ja else 'Readout off')))):
        y=392+312*i
        _txt(ui,778,y,label,33,WHT)
        _txt(ui,1788,y,f'{sum(bits)} / 32',55,C,'rm',True,_ease(.015+.32*i,.155+.32*i,u))
        for j,b in enumerate(bits):
            f=_ease(.015+.32*i+.005*j,.115+.32*i+.005*j,u)
            x=793+j*31.5
            if i:
                _line(ui,(x,477),(x,477+135*f),_mix(EDGE,LINE if b else RED,f),2)
            _mark(ui,x,y+66 if i==0 else y-73,b,f,10)
    _line(ui,(772,772),(1798,772))
    _disc(ui,788,824,7,C)
    _txt(ui,810,824,'メッシュの熱応答は両方で有効' if ja else 'Mesh heat response stays on in both tests.',28,D)
    _txt(ui,810,875,'合否が変わった試験はゼロ' if ja else 'No flight changed its pass or fail result.',29,C,op=_ease(.58,.78,u))

def draw(ui,key,u,ja):
    """Draw inside x=750..1815, y=255..914 on the caller's overlay."""
    if key in ('matrix','fast'):
        _matrix(ui,u,ja,key=='fast')
    else:
        {'trials':_trials,'score':_score,'miss':_miss,'silent':_silent}[key](ui,u,ja)
