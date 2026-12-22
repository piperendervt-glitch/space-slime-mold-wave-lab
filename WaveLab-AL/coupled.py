"""E6 supplemental. Integrate actual charge, thermal delay and osculating orbit on one time base.
Electromagnetic channels in the rest configuration; outgoing power absorbs O(v/c) work correction.
The two handed diffraction patterns have equal absorptance. Initial normal and roll are maintained."""
import numpy as np,json
from math import sqrt,atan2,tanh,sin,cos,hypot,pi
from numba import njit
from solar import AU,GM,yr,c
from design import table,R
@njit
def living(params,dt0,cost,orientation,spin,adapt,flare):
 x=AU;y=0.;u=0.;v=spin*sqrt(GM/AU);T=294.;state=0.;charge=60.;t=0.;E0=-GM/(2*AU)
 prevX=x;prevY=y;work=0.;good=0.;hot=0;net=0.;radiation=0.;intercept=0.;escaped=0.;heatlimit=330.
 minT=T;maxT=T;maxerr=0.;hits=0.;shadow_end=100*86400.+360.;recovered=-1.
 out=np.zeros((9000,14));j=0;record=0
 while t<yr-.001:
  dist=hypot(x,y);ex=x/dist;ey=y/dist;dt=min(yr-t,dt0)
  P=3.4025*(AU/dist)**2
  if flare and 100*86400<=t<shadow_end:P=0.
  if flare and 200*86400<=t<200*86400+900:P*=1.7
  cr,ct,A,reflect,trans,scat=params
  if adapt:
   # Ideal benchmark only for orientation=1. For 2 use a stellar frame and consecutive Sun-bearing samples.
   hand=1. if orientation==0 else spin if orientation==1 else np.sign(prevX*y-prevY*x) if orientation==2 else 0.
   ct*=hand*sin(1.45*state)
  if P==0:cr=ct=0.
  fx=P*(cr*ex-ct*ey)/c;fy=P*(cr*ey+ct*ex)/c
  gen=P*A*.18
  if gen<cost:dt=min(dt,charge/(cost-gen))
  dE=min(120-charge,dt*(gen-cost));rad=.0025*.8*5.670374419e-8*(T**4-3**4)
  dH=(P*A-rad)*dt-dE;W=(fx*u+fy*v)*dt
  # Account for the mechanical work once. No optical pressure is also used as free electrical power.
  leave=(reflect+trans+scat)*P*dt-W
  maxerr=max(maxerr,abs(P*dt-leave-W-dE-rad*dt-dH))
  intercept+=P*dt;escaped+=leave;radiation+=rad*dt;work+=W
  charge+=dE;T+=dH/12;net+=(gen-cost)*dt
  state+=(tanh((T-287)/6)-state)*(1-np.exp(-dt/90))
  if gen>=cost:good+=dt
  minT=min(minT,T);maxT=max(maxT,T)
  if t>=shadow_end and recovered<0 and charge>=119.999:recovered=t+dt-shadow_end
  prevX=x;prevY=y
  u+=.5*dt*(-GM*x/dist**3+fx/.01);v+=.5*dt*(-GM*y/dist**3+fy/.01)
  x+=dt*u;y+=dt*v;d=hypot(x,y)
  u+=.5*dt*(-GM*x/d**3+fx/.01);v+=.5*dt*(-GM*y/d**3+fy/.01)
  t+=dt
  E=.5*(u*u+v*v)-GM/d;da=(-GM/(2*E)-AU)/1000
  failed=T<240 or T>heatlimit or charge<=1e-8
  if t>=record or failed:
   out[j]=[t,P,A*P,gen,charge,T,state,ct,da,d/AU,net,work,radiation,escaped];j+=1;record+=3600
  if failed:break
 return np.array([t,good/t,net,charge,minT,maxT,da,work,(E-E0)*.01-work,maxerr,intercept,escaped,radiation,recovered]),out[:j]
if __name__=='__main__':
 opt=json.loads((R/'optical.json').read_text())
 rows=[]
 for name,orientation,adapt in [('fixed',0,False),('thermal',0,True),('ideal',1,True),('history',2,True),('unknown',3,True)]:
  for spin in (1,-1):
   for cost in (.12,.16):
    for dt in (60,15):
     r,a=living(np.array(opt['trained']),dt,cost,orientation,spin,adapt,True)
     assert r[9]<1e-9
     rows.append(dict(body=name,spin=spin,cost_W=cost,dt=dt,**dict(zip('life_s sustainable_fraction net_J charge_J min_K max_K da_km work_J orbit_err_J balance_J_step incident_J escape_J radiation_J recharge_after_shadow_s'.split(),r))))
     if spin==1 and name=='history' and cost==.12 and dt==15:
      np.savetxt(R/'E6-coupled-history.csv',a,delimiter=',',header='s,P_W,abs_W,converted_W,charge_J,T_K,state,Ct,da_km,r_AU,net_J,work_J,radiated_J,escape_J',comments='')
      print(rows[-1])
 table('E6-coupled',rows)
