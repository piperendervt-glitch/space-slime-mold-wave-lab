"""AL4-5. Hypothetical passive two-port interferometer, in vacuum. No measured PLA properties."""
from design import *
sigma=5.670374419e-8
def response(T,q,hot,model):
 # Two external phase paths. The material state modifies n, hence phase before power splitting.
 dn=.05*np.tanh((T-300)/12) if model=='instant' else .05*q if model=='memory' else 0
 delta=2*np.pi*25*dn/L
 A=.46 if not hot else .22
 R=.09;S=.04;D=1-A-R-S
 b=np.sin(delta)
 return A,R,S,D*(1-b)/2,D*(1+b)/2,delta
def simulate(model,dt=1):
 T=280.;q=-1.;E=20.;limit=60.;hot=False;data=[]
 for k in range(round(6000/dt)):
  t=k*dt;Pin=3.6 if t%3000<1550 else .55
  if T>=313:hot=True
  if T<=305:hot=False
  a,r,s,left,right,delta=response(T,q,hot,model)
  assert abs(a+r+s+left+right-1)<1e-12
  Fx=K*Pin*.68*(left-right)
  Fz=K*Pin*(1+r-(left+right)*np.sqrt(1-.68**2))
  conv=.15*Pin*a;use=min(.055,E/dt+conv);dE=min((limit-E)/dt,conv-use)
  rad=.0026*.79*sigma*(T**4-3**4)
  heat=a*Pin-dE-rad
  balance=Pin-(r+s+left+right)*Pin-dE-rad-heat
  assert abs(balance)<1e-12 and Fz>=0
  data.append(dict(time_s=t,P_W=Pin,T_K=T,state=q,delta_rad=delta,A=a,R=r,S=s,minus_port=left,plus_port=right,
   Fx_nN=Fx,Fz_nN=Fz,ideal_Fx_only_nN=-.35*K*Pin*np.tanh((T-300)/10),charge_J=E,converted_W=conv,use_W=use,
   spill_W=conv-use-dE,rad_W=rad,heating_W=heat,balance_W=balance))
  E+=dE*dt;T+=dt*heat/12
  q+=(np.tanh((T-300)/12)-q)*(1-np.exp(-dt/90))
 return data
if __name__=='__main__':
 output=[]
 for mode in ['fixed','instant','memory']:
  a=simulate(mode);b=simulate(mode,.5)
  table('E4-'+mode,a)
  x=np.array([r['Fx_nN'] for r in a]);temp=np.array([r['T_K'] for r in a])
  i=np.flatnonzero(np.diff(np.signbit(x)))+1
  if mode!='fixed':assert x.min()<0<x.max()
  output.append(dict(model=mode,min_K=temp.min(),max_K=temp.max(),min_nN=x.min(),max_nN=x.max(),
   zero_s=str(i.tolist()),switch_K=str(temp[i].round(3).tolist()),energy_to_first_switch_J=sum(r['A']*r['P_W'] for r in a[:i[0]]) if len(i) else '',
   max_deltaT_K=max(abs(temp-[r['T_K'] for r in b[::2]])),max_residual=max(abs(r['balance_W']) for r in a)))
 table('E4-summary',output);print(*output,sep='\n')
