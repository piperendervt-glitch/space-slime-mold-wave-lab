"""Shots from the control experiment. Distances in metres and velocity errors in mm/s."""
from sequence import *
def three(r,t,u,sec,number):
    # Camera separation illustrates cloned states. There are no cross-sail interactions.
    split=pop(u,sec[1]-.012,.21) if number==10 else 1
    a=split if number==10 else 1+u if number==11 else 2
    dist=pop(u,sec[1]-.09,.2) if number==13 else 0.
    r.start(t,moon=(965-62*a,2968+171*split,2110),key=(-.35,.78,-.44),longitude=-.09+.038*a+.04*dist,shift=(100*a+219*dist,-71),haze=.78)
    badge()
    ey,label={10:('S T A R T E D    2    K M    A H E A D','One flight, three copies'),
              11:('F R O M    O R B I T    4 0','Three ways to split the light'),
              13:('D I S T U R B A N C E    A F T E R    4 0    O R B I T S','One push for all three')}[number]
    eyebrow(97,92,ey)
    txt((91,183),label,67)
    cy=498
    for j in ([1] if split<.012 else [0,2,1]):
        name,lab,col=modes[j]
        cx=960+(j-1)*572*split
        if number==13:cx-=60-60*dist
        scale=237-62*split
        if number==13:scale=148
        body(r,t,(cx,cy),scale,pa['before'],(-.97,.29-.16*a,.73+.026*a),-.25+.26*a+.065*dist)
        if number==10:
            k=pop(u,.54+.116*j,.115)
            st,value=[('Gap to target',f"{pa['before'][1]:.2f} m"),('Relative speed',f"{pa['before'][2]:.2f} mm/s"),('Hinges A and B',f"{pa['before'][9]:.1f} K  /  {pa['before'][10]:.1f} K")][j]
            txt((cx,802),st,34,D,'r','mm',k);txt((cx,869),value,49,WHT,'s','mm',k)
        if number==11:
            k=pop(u,sec[j]-.04,.128)
            line((cx-182,758),(cx+182,758),col,3,k)
            txt((cx,816),lab,50,col,'s','mm',k)
            txt((cx,889),['Hold A at 86.47%','Reuse the original sequence','Update from new timings'][j],34,D,'r','mm',k)
        if number==13:
            txt((cx,747),lab,46,col,'s','mm')
            k=pop(u,.17,.16)
            arrow((cx+135,cy),(cx+140+107*k,cy),col,k,7,26)
            for idx in range(3):
                x=cx-206-(t*135+63*idx)%72
                line((x,cy-40+idx*40),(x+47,cy-40+idx*40),col,3,k*(1-.79*dist))
    if number==10:
        txt((960,985),'Snapshot after 40 orbits    /    All three start from this exact state',31,C,'s','mm',pop(u,.32))
    if number==11:txt((960,994),'All three use the same body and the same physics.',31,D,'r','mm')
    if number==13:
        txt((960,871),'+1 mm/s along the orbit',63,WHT,'s','mm',pop(u,sec[1]-.03))
        txt((960,970),'No warning signal reaches the controller.',35,C,'r','mm',pop(u,sec[2]-.054))

def no_push(r,t,u,sec):
    m=(1502,548,239);tr=(314,.87,.24,1)
    r.start(t,moon=m,track=tr,key=(-.72,.31,.02),longitude=.088+.017*u,shift=(71*u,-14))
    title('C O N T R O L    R U N     /     N O    P U S H','Can a recording imitate steering?')
    tail(m,tr,pi+TAU*u,t)
    p=trial('replay',dv=0)['trace'][1920:]
    q=orig['trace'][1920:]
    assert np.array_equal(p,q)
    x0,y0,x1,y1=189,806,1109,387
    for d in [0,40,80]:
        y=y0-(y0-y1)*d/80
        line((x0,y),(x1,y),FAINT,1,.78);txt((x0-22,y),f'{d} m',30,D,'r','rm')
    for d in [40,50,60,70,80]:
        x=x0+(x1-x0)*(d-40)/40
        line((x,y1),(x,y0),FAINT,1,.36)
        txt((x,849),str(d),30,D,'m','mm')
    txt((649,934),'Orbits completed',32,D,'r','mm')
    for x,lab,c in [(191,'Replay',G),(451,'Live',C)]:
        line((x,305),(x+51,305),c,5)
        txt((x+78,305),lab,37,c)
    txt((1110,305),'Gap to target',34,D,'r','rm')
    stop=40+40*pop(u,.046,.635)
    for seq,c,w in [(p,G,10),(q,C,4)]:
        end=np.searchsorted(seq[:,0],stop,side='right')
        proj=seq[:end,:2]*[(x1-x0)/40,-(y0-y1)/80]+[2*x0-x1,y0]
        path([tuple(z) for z in proj],c,w)
        dot(tuple(proj[-1]),w+3,c)
    k=pop(u,sec[1]-.05,.16)
    if k>.01:s.ui.rounded_rectangle((1321,430,1687,670),40,fill=(1,9,19,round(195*k)))
    txt((1504,514),'0 m',79,C,'b','mm',k)
    txt((1504,602),'between them',36,WHT,'s','mm',k)
    txt((1509,919),'Both traces coincide',36,D,'s','mm',k)

def wait_update(r,t,u,sec):
    m=(1341,563,300);tr=(m[2]*1837.4/1737.4,1,0,1)
    r.start(t,moon=m,track=tr,key=(-1,0,.02),sun=(64,527,41),penumbra=1,longitude=-.17+.054*u,shift=(46*u,45))
    title('A F T E R    T H E    P U S H','Waiting for the next light signal',63)
    ev=pa['events'][40]
    stop=ev['lap']-40
    f=stop*pop(u,.025,sec[2]+.005)
    tail(m,tr,pi+TAU*f,t,ln=.24)
    reached=pop(u,sec[2]+.01,.09)
    for event,lab in [('tin','Enter'),('tout','Exit')]:
        frac=ev[event]/period-40
        p=orbitpos(m,tr,pi+TAU*frac)
        k=.48+.52*pop(f,frac-.015,.015)
        dot(p,10,BLUE,k,True,3)
        line((p[0]+11,p[1]),(1644,p[1]),BLUE,2,k)
        txt((1670,p[1]),lab,33,BLUE,'s',alpha=k)
    txt((228,329),'Time since push',37,D,'r')
    txt((221,428),f'{period*f/60:.2f} min',74,C)
    txt((224,570),'Light sent to A',37,D,'r')
    for j,(name,lab,col) in enumerate(modes):
        y=666+j*93
        txt((232,y),lab,41,col)
        d=trial(name)
        val=d['before'][3] if f<stop else d['events'][40]['u']
        txt((712,y),f'{val:.2f}%',49,col,'s','rm')
        if j>0 and reached>0:
            arrow((753,y+10*(1 if j==1 else -1)*-1),(753,y+18*(1 if j==1 else -1)),col,reached,4,13)
    txt((105,985),'The light split updates at shadow exit.',32,D,'r')
    txt((1365,984),'One orbit takes 117.79 min',28,D,'r','mm')
def milliseconds(r,t,u,sec):
    r.start(t,moon=(264,1445,662),key=(.87,.2,-.72),sun=(412,806-273*pop(u,.03,.61),51),shift=(84*u,189),longitude=.14+.024*u)
    title('S E N S O R    P R E C I S I O N','A tiny change in shadow timing',65)
    a=pa['events'][40]['tout'];b=orig['events'][40]['tout']
    delta=(a-b)*1e3
    x=1000;scale=87;xx=x+scale*delta
    tx='Exit from shadow after orbit 40'
    txt((1260,344),tx,37,D,'r','mm')
    for j in range(-2,9):
        xx0=x+scale*j
        line((xx0,555),(xx0,585),FAINT,2,.85)
        if j%2==0:txt((xx0,620),str(j),31,D,'m','mm')
    line((x-174,555),(x+scale*8,555),D,2)
    for i,(x1,lab,c) in enumerate([(x,'No push',G),(xx,'With push',C)]):
        k=pop(u,.09+i*.13,.17)
        line((x1,475),(x1,552),c,5,k);signal((x1,551),c,t,1.1,k)
        txt((x1,438),lab,40,c,'s','mm',k)
    txt((1260,697),'Milliseconds after the original exit',32,D,'r','mm')
    txt((1260,813),f'+{delta:.2f} ms',84,C,'s','mm',pop(u,.28,.16))
    txt((1260,940),'Ideal timing in the model',37,D,'r','mm',pop(u,sec[1]-.05))
    # Show one sail emerging, with the thermal state sampled after eclipse.
    rec=pa['trace'][1920+34]
    body(r,t,(426+107*u,559-172*u),139,rec,(-1,.13,.78),-.5+.49*u,.22+.78*pop(u,.075,.43))

def chart(r,t,u,x,y,w,h,lo,hi,ymax,grid,ticks,suffix):
    def X(z):return x+w*(z-lo)/(hi-lo)
    def Y(z):return y-h*z/ymax
    for v in grid:
        level=Y(v)
        line((x,level),(x+w,level),FAINT,2,.46)
        txt((x-19,level),f'{v:,}'+suffix,29,D,'r','rm')
    for v in ticks:
        xx=X(v);line((xx,y),(xx,y-h),FAINT,1,.48)
        txt((xx,y+39),str(v),30,D,'m','mm')
    txt((x+w/2,y+111),'Orbits completed',33,D,'r','mm')
    return X,Y
def drawplot(rec,col,x,y,idx,lo,hi,weight=4):
    data=rec['trace']
    l,r=np.searchsorted(data[:,0],[lo,hi+1e-6])
    if l>=r:return
    pts=list(zip(x(data[l:r,0]),y(data[l:r,idx])))
    path(pts,col,weight,.99);dot(pts[-1],8,col);dot(pts[-1],4,WHT)
def distances(r,t,u,sec):
    bg(r,t,u)
    title('S T A R T E D    A H E A D    /    + 1    mm/s','How far does each sail drift?')
    x,y=chart(r,t,u,221,849,960,505,40,80,1500,[0,500,1000,1500],[40,50,60,70,80],' m')
    s.ui.rectangle((x(70),y(1500),x(80),y(0)),fill=color(C,.085))
    dash((x(70),y(1500)),(x(70),y(0)),C,2,.59,20)
    txt((x(75),294),'Scored window',29,C,'s','mm')
    dash((x(40),y(1000)),(x(80),y(1000)),WHT,2,.7,20)
    txt((x(40)+8,y(1000)-35),'Limit',30,D)
    txt((x(40),284),'Gap to target',34,D,'r')
    txt((1309,287),'Peak in last 10 orbits',36,D,'r')
    current=40+40*pop(u,.045,.548)
    for j,(name,lab,col) in enumerate(modes):
        q=trial(name)
        drawplot(q,col,x,y,1,40,current,6 if j==2 else 4)
        start=.48+.06*j;k=pop(u,start,.117)
        yy=385+j*182
        line((1312,yy),(1378,yy),col,6)
        txt((1404,yy),lab,39,col)
        txt((1311,yy+74),f"{q['peak']:,.1f} m",62,col,'s',alpha=k)
        if j<2:line((1312,yy+128),(1784,yy+128),FAINT,1,.6)
    txt((1312,968),'All three received the same push.',30,D,'r')
def outcomes(r,t,u,sec):
    bg(r,t,u);title('L I V E    C O N T R O L    /    + 1    mm/s','Close enough, but still moving')
    txt((98,295),'Highest values over the last ten orbits',39,D,'r')
    b=pop(u,sec[1]-.053,.13)
    for x,st,c,vis in [(105,'Start',D,1),(604,'Distance to target',D,1),(1187,'Relative speed',D,b)]:
        txt((x,426),st,38,c,'r',alpha=vis)
    for j,(q,lab) in enumerate([(pa,'2 km ahead'),(pb,'2 km behind')]):
        yy=567+j*181;k=pop(u,.028+.099*j,.13)
        line((104,yy-90),(1772,yy-90),FAINT,1,.78)
        txt((105,yy),lab,48,WHT,'s',alpha=k)
        txt((605,yy),f"{q['peak']:.1f} m",64,C,'s',alpha=k)
        txt((971,yy),'PASS',33,C,'m',alpha=k)
        w=pop(u,sec[1]-.03+.098*j,.14)
        txt((1186,yy),f"{q['speed']:.2f} mm/s",59,RED,'s',alpha=w)
        txt((1619,yy),'FAIL',33,RED,'m',alpha=w)
    line((104,840),(1772,840),FAINT,1,.77)
    txt((106,912),'Limits',35,D)
    txt((605,912),'1,000 m',39,D,'r')
    txt((1186,912),'50 mm/s',39,D,'r',alpha=b)
def rewind(r,t,u,sec):
    bg(r,t,u)
    title('L I V E    C O N T R O L    /    + 1    mm/s','Why the last instant can mislead',65)
    txt((194,299),'Relative speed',36,D,'r')
    x,y=chart(r,t,u,218,844,993,487,70,80,70,[0,25,50,70],[70,72,74,76,78,80],' mm/s')
    s.ui.rectangle((x(70),y(70),x(80),y(50)),fill=color(RED,.081))
    dash((x(70),y(50)),(x(80),y(50)),RED,3,.93,19)
    txt((1205,301),'Limit   50 mm/s',32,RED,'s','rm')
    w=pop(u,sec[2],.377);lap=80-10*w
    if .001<w<.999:line((x(lap),y(70)),(x(lap),y(0)),C,2,.82)
    v=pop(u,.682,.081)
    txt((1330,340),'At the finish',43,WHT,'s',alpha=1-v)
    txt((1330,340),'Peak over 10 orbits',41,WHT,'s',alpha=v)
    for j,(q,col,lab) in enumerate([(pa,G,'Started ahead'),(pb,BLUE,'Started behind')]):
        drawplot(q,col,x,y,2,lap,80,4)
        dot((x(80),y(q['endSpeed'])),8,col)
        xpos=x(q['speedLap']);ypos=y(q['speed'])
        dot((xpos,ypos),13,RED,v,True,3)
        yy=461+191*j
        line((1334,yy),(1381,yy),col,5)
        txt((1408,yy),lab,34,col)
        for val,c1,k in [(q['endSpeed'],C,1-v),(q['speed'],RED,v)]:
            txt((1331,yy+77),f'{val:.2f} mm/s',55,c1,alpha=k)
    txt((1331,882),'Both below 50',39,C,'s',alpha=1-pop(u,.29))
    txt((1331,882),'Both exceed 50',39,RED,'s',alpha=v)
def sweep(r,t,u,sec):
    bg(r,t,u)
    title('L I V E    C O N T R O L    /    1 2    T R I A L S','What if the push changes?')
    txt((101,287),'Two starts, two directions, three strengths',36,D,'r')
    txt((105,457),'Push size',36,D,'r')
    txt((1753,457),'Passed',36,D,'r','rm')
    for x,st in [(695,'Started ahead'),(1255,'Started behind')]:
        txt((x,378),st,37,WHT,'s','mm')
        line((x-245,418),(x+245,418),FAINT,2,.65)
        for z,lab in [(-130,'Brake'),(130,'Boost')]:txt((x+z,462),lab,33,D,'r','mm')
    for i,size in enumerate([.1,1,10]):
        y=577+145*i
        start=[sec[1]-.174,sec[1]+.078,sec[2]-.023][i]
        k=pop(u,start,.128)
        line((105,y-63),(1761,y-63),FAINT,1,.6)
        txt((105,y),f'{size:g} mm/s',45,WHT)
        passed=0
        for j,(x,off,sign) in enumerate([(565,2000,-1),(825,2000,1),(1125,-2000,-1),(1385,-2000,1)]):
            ok=trial('live',off,sign*size)['pass'];passed+=int(ok)
            col=C if ok else RED
            z=pop(u,start+j*.015,.078)
            dot((x-70,y),7,col,z)
            txt((x+18,y),'PASS' if ok else 'FAIL',37,col,'m','mm',z)
        txt((1750,y),f'{passed} / 4',49,[C,WHT,RED][i],'s','rm',k)
    txt((106,996),'A pass requires both limits for all ten orbits.',31,D,'r')
def along(r,t,u,sec):
    # Each integer orbit has the same target phase. Tween between photographs only.
    r.start(t,moon=(1430-270*u,2952,2039),key=(-.62,.46,-.42),longitude=.17+.037*u,shift=(270*u,49),dim=.87)
    title('O N E    F R A M E    P E R    O R B I T','Riding with the target')
    f=pop(u,.115,.674)
    lap=40+40*f
    start=int(lap)
    weight=lap-start
    txt((1818,197),f'Orbit {round(lap)} / 80',46,WHT,'s','rm')
    mid=992;sc=.582
    dash((mid,354),(mid,915),C,3,.8,22)
    signal((mid,347),C,t,1.06)
    txt((mid,291),'Target',34,C,'s','mm')
    for sign,word in [(-1,'Behind'),(1,'Ahead')]:
        x=mid+sign*312
        txt((x,314),word,32,D,'r','mm')
        arrow((mid+sign*141,352),(mid+sign*486,352),D,.68,2)
    for i,(mode,name,col) in enumerate(modes):
        data=trial(mode)['trace'][::48]
        q=mix(data[start],data[min(80,start+1)],weight)
        x=mid+sc*q[6];y=470+187*i
        line((331,y),(1801,y),FAINT,2,.6)
        line((mid,y),(x,y),col,5,.91)
        for j in range(40,start):
            dot((mid+data[j,6]*sc,y),4,col,.31+.65*(j-40)/40)
        txt((102,y-30),name,42,col)
        txt((103,y+30),f'{q[6]:+,.0f} m'.replace('-0 m','0 m'),37,WHT,'r')
        body(r,t,(x,y),61,q,(-1,.1,.79),-.26+.53*u)
        dot((x,y),81,col,.8,True,3)
    s.ui.rounded_rectangle((88,956,1169,1036),36,fill=(2,11,21,199))
    txt((115,993),'Along the orbit only    /    Separate rows    /    Sails enlarged',32,D,'r')
def follow(r,key,t,u,sec):
    s.ui=r.ui
    if key=='n22':return along(r,t,u,sec)
    if key in ('n10','n11','n13'):three(r,t,u,sec,int(key[1:]))
    else:{'n12':no_push,'n14':wait_update,'n21':milliseconds,'n15':distances,'n16':outcomes,'n20':rewind,'n17':sweep}[key](r,t,u,sec)
