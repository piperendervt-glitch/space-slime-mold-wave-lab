"""AL4, AL6-8. No centre coordinates supplied to any controller. Passive life models, assumptions in README."""
from design import *
from solar import labels,yr,AU,orbit
from numba import njit
from math import sqrt,exp,tanh,cos,sin,pi,hypot
@njit
def budget(t,inputs,rate,capacity):
 # input columns incident, absorbed, reflected, transmitted, scattered, mechanical power
 E=capacity/2;T=294.;life=0.;ok=0.;net=0.;storage=0.;heat=0.;rad=0.;conv=0.;peak=T;low=T;res=0.;work=0.;incident=0.
 dt_nom=t;interval=1 if len(inputs)<5000 else 60;detail=np.zeros((len(inputs)//interval+3,12));j=0;cause=0
 for i,(P,A,R,Tr,S,W) in enumerate(inputs):
  # First-order Doppler energy exchange is assigned across all escaping channels in proportion to power.
  scale=1-W/(Tr+R+S) if Tr+R+S>0 else 1.
  R*=scale;Tr*=scale;S*=scale
  converted=.18*A;t=min(dt_nom,E/(rate-converted)) if converted<rate else dt_nom;use=min(rate,converted+E/t)
  delta=min((capacity-E)/t,converted-use)
  loss=.0025*.8*5.670374419e-8*(T**4-3**4)
  dH=A-delta-loss
  err=abs(P-A-R-Tr-S-W)+abs(A-delta-loss-dH)
  res=max(res,err);work+=t*W;incident+=P*t;net+=(converted-rate)*t;conv+=converted*t
  storage+=delta*t;heat+=dH*t;rad+=loss*t;E+=delta*t;T+=dH*t/12
  life+=t;ok+=t*(converted>=rate);peak=max(peak,T);low=min(low,T)
  if i%interval==0 or E<=1e-8 or T>330 or T<240:
   detail[j]=[life,P,A,R,Tr,S,W,E,T,converted,loss,net];j+=1
  if E<=1e-8 or T>330 or T<240:
   cause=1 if E<=1e-8 else (2 if T>330 else 3);break
 return np.array([life,100*ok/life,net,E,low,peak,cause,res,incident,conv,storage,heat,rad,work]),detail[:j]
def solar_budget():
 rows=[];o=json.loads((R/'optical.json').read_text())
 for key in labels[1:]:
  a=np.loadtxt(R/f'orbit-{key}.csv',delimiter=',',skiprows=1)
  step=60.;t=np.arange(.5*step,yr,step)
  P=3.4025/np.interp(t,a[:,0]*yr,a[:,3])**2
  W=np.interp(t,a[:,0]*yr,a[:,10])
  if key in ['pro','retro']:P*=np.sqrt(2/3)
  splits=[0.,1.,0.,0.] if key in ['mirror','pro','retro'] else o['fixed' if key=='fixed' else 'trained'][2:]
  for cost in [.12,.16]:
   inputs=np.c_[P,P[:,None]*splits,W];record,trace=budget(step,inputs[:100] if key in ("mirror","pro","retro") else inputs,cost,120.)
   assert record[7]<1e-10 and abs(record[10]-record[3]+60)<1e-5
   rows.append(dict(mode=key,demand_W=cost,**dict(zip('life_s sustainable_pct net_J stored_J low_K peak_K stop balance_W incident_J converted_J delta_battery_J delta_heat_J radiated_J work_J'.split(),record))))
   if cost==.12:np.savetxt(R/f'energy-{key}.csv',trace,delimiter=',',header='s,Pin,A,R,T,S,work_W,charge_J,T_K,converted_W,rad_W,net_J',comments='')
 table('E6-ledger',rows)
@njit
def run(g,path,period,trace=False):
 # g = signed grating efficiency, nonlinear absorptance, split between cells, layer count, aperture radius,
 # response amplitude and crossover K. Local incident fluxes only. z and attitude mechanically constrained.
 slope,abs0,imb,layers,width,therm,T0=g
 mass=5+width*.3+layers*.68
 dt=5.;x=0.;v=0.;E=9.;T=284.;ok=0;life=0;net=0.;ss=0.;err=0.;re=0;outside=False;peak=T
 points=np.zeros((int(period*6/dt)+1 if trace else 1,10));cnt=0
 for leg in range(6):
  for j in range(int(period/dt)):
   b=path[leg]+(path[leg+1]-path[leg])*j*dt/period
   flux=1.8*path[leg+7]
   if leg==3 and j*dt<90:flux*=.1
   a=abs0*(1-therm*tanh((T-T0)/12))
   a=min(.8,max(.05,a))
   P=0.;F=0.
   for k in range(12):
    q=(k+.5)/6-1
    dw=flux*width/6*exp(-.5*((x+q*width-b)/5.)**2)/(5*sqrt(2*pi))
    # Signed deflection coefficient from opposite grating sectors, rest exits axially
    out=-slope*(1-exp(-layers))*tanh((q-imb)*4)
    P+=dw;F-=K*dw*(1-a)*out
   v+=dt*F*.001/mass;x+=dt*v
   rate=.081+.002*layers
   gen=.20*P*a;de=min(18-E,(gen-rate)*dt)
   E+=de;T+=((a*P-.002*.78*5.670374419e-8*T**4)*dt-de)/(1.2*mass)
   peak=max(peak,T);life+=dt;ok+=gen>=rate;net+=(gen-rate)*dt;ss+=(x-b)**2
   err=max(err,abs(x-b))
   if gen>=rate and outside:re+=1
   outside=gen<rate
   if trace:points[cnt]=[life,x,b,E,T,P,F,gen,rate,net];cnt+=1
   if E<=0 or T>330 or T<240:return np.array([life,net,ok*dt/life,sqrt(ss*dt/life),re,peak,err,mass]),points[:cnt]
 return np.array([life,net,ok*dt/life,sqrt(ss*dt/life),re,peak,err,mass]),points[:cnt]
def evolve():
 rng=np.random.default_rng(661)
 paths=np.c_[np.zeros(56),rng.uniform(-9,9,(56,6)),rng.uniform(.55,1.6,(56,6))]
 np.save(R/'AL6-paths.npy',paths)
 lo=np.array([-1,.25,-.25,1,6,0,272]);hi=np.array([1,.65,.25,3,12,.65,315])
 def clip(X):
  x=np.clip(X,lo,hi);x[:,3]=np.rint(x[:,3]);x[:,4]=np.round(x[:,4]/.4)*.4
  return x
 pop=clip(rng.uniform(lo,hi,(32,7)));hist=[];genomes=[]
 def score(g,paths,t):return np.mean([run(g,p,t)[0] for p in paths],0)
 for gen in range(14):
  scores=np.array([score(g,paths[:16],900) for g in pop])
  order=np.argsort(-scores[:,0],kind='stable') # survival only; no reward on position, direction, speed or temperature
  best=pop[order[0]];worst=pop[order[-1]]
  if gen==0:first=best.copy();failed=worst.copy()
  hist.append(dict(generation=gen,top_s=scores[:,0].max(),bottom_s=scores[:,0].min(),mean_s=scores[:,0].mean(),top_genes=json.dumps(best.tolist()),worst_genes=json.dumps(worst.tolist())))
  genomes.append(np.c_[pop,scores])
  elite=pop[order[:6]];pop=clip(np.vstack([elite,elite[rng.integers(0,6,26)]+rng.normal(0,.105,(26,7))*(hi-lo)]))
 table('AL6-history',hist);np.save(R/'AL6-population.npy',genomes)
 rows=[];replay={}
 for key,g in [('champion',best),('initial',first),('failed',failed),('no_grating',np.r_[0,best[1:]]),('reversed',np.r_[-best[0],best[1:]]),('no_thermal',np.r_[best[:5],0,best[-1]])]:
  for t in [300,900,1800]:
   result=score(g,paths[16:],t)
   rows.append(dict(model=key,period=t,genes=json.dumps(g.tolist()),**dict(zip('life_s net_J sustainable_fraction rms_mm reentries peak_K max_err_mm mass_g'.split(),result))))
  replay[key]=run(g,paths[16],900,True)[1][::3].tolist()
 save('evolution',replay);table('AL6-holdout',rows)
 print('evolution',hist[0],hist[-1],rows[1],rows[10])
def satellites():
 # Point gravities, equatorial plane, synthetic shadow cylinder and source schedules. Sun along +x.
 data=[]
 for name,mu,radius,h in [('Earth',3.98600435507e14,6371e3,450e3),('Moon',4.902800118e12,1737e3,100e3),('Bennu',4.892,245,800)]:
  for steps in [1800,3600]:
   r0=radius+h;period=2*pi*sqrt(r0**3/mu);dt=period/steps
   x=np.array([r0,0.]);v=np.array([0.,sqrt(mu/r0)])
   for j in range(steps*2):
    def acc(X,t):
     lit=not(X[0]>0 and abs(X[1])<radius)
     sun=3.4025*lit*(1+.04*exp(-((t/period-1.2)/.018)**2))
     sat=.2*float((t%500)<80)
     return -mu*X/np.linalg.norm(X)**3+np.array([sun,sat])/(299792458*.01),sun,sat
    a,p,b=acc(x,dt*j);v+=.5*dt*a;x+=dt*v;v+=.5*dt*acc(x,dt*(j+1))[0]
    if j%(steps//300)==0:data.append(dict(body=name,steps=steps,t_s=dt*(j+1),x_m=x[0],y_m=x[1],alt_m=np.linalg.norm(x)-radius,sun_W=p,beacon_W=b))
    if np.linalg.norm(x)<=radius:break
 table('AL7-local',data)
def swarm():
 # Thin, separate parallel tracks in z. Each layer intercepts power left by the previous one.
 # Isotropic +/- x scatter: one neighbour on either side catches a distance-limited fraction.
 rows=[];replays={}
 for mode,N in [('solo',1),('independent',7),('shadow',7),('scatter',7),('bonded',7),('repel',7)]:
  x=np.linspace(-22,22,N) if N>1 else np.array([0.]);v=np.zeros(N);bonds=set();initial=x.copy()
  grid=np.linspace(-50,50,501);base=np.exp(-.5*(grid/13)**2);base/=base.sum()
  dt=2.;replay=[]
  for k in range(2501):
   rays=base.copy();p=np.zeros(N);f=np.zeros(N);couple=np.zeros(N)
   for i,a in enumerate(x):
    q=grid-a;w=(base if mode=='independent' else rays)*(abs(q)<=7)
    p[i]=w.sum();rays-=w if mode!='independent' else 0.
    f[i]=K*.5*np.sum(w*np.tanh(q/2))*(-1 if mode=='repel' else 1)
   absorbed=.4*p
   if mode in ['scatter','bonded','repel']:
    for i in range(N):
     for sign in (-1,1):
      dist=sign*(x-x[i]);near=np.where(dist>0,dist,np.inf);j=np.argmin(near)
      if near[j]<15:
       caught=.05*p[i]/(1+(near[j]/4)**2)
       absorbed[j]+=caught;f[j]+=sign*K*caught
   if mode=='bonded':
    for i in range(N-1):
     delta=x[i+1]-x[i]
     if abs(delta)<4 and i not in bonds:bonds.add(i)
     if i in bonds:
      # conservative spring zero energy at +4 mm on capture, residual potential recorded by the trajectory
      force=.35*(delta-4)
      couple[i]+=force;couple[i+1]-=force
   assert abs(couple.sum())<1e-10 and (mode=='independent' or p.sum()<=1+1e-10)
   if k%10==0:
    rows.append(dict(mode=mode,s=k*dt,std_mm=x.std(),intercept_W=p.sum(),absorbed_W=absorbed.sum(),links=len(bonds),above_40mW=int((absorbed>.04).sum()),internal_nN=couple.sum()))
    replay.append([k*dt,x.tolist(),absorbed.tolist(),sorted(bonds)])
   v+=(f+couple)*dt*.0001;x+=v*dt
  replays[mode]=replay;print('swarm',rows[-1])
 table('AL8',rows);save('swarm',replays)
if __name__=='__main__':solar_budget();evolve();satellites();swarm()

