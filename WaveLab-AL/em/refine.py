"""E1, stage 2. Search a small buildable family directly with 3-D FDTD, hold out finer grids."""
import numpy as np, itertools,json,sys,csv
from external import D,R,solve
sys.path.insert(0,str(R.parent))
from design import mode,save,table
# All lengths are multiples of 0.4 mm. Rails are included in both field and mass.
cases=[]
for N,depth,gap in itertools.product([8,9,10,11,12,13,14,16],[1.2,1.6,2,2.4,2.8,3.2],[4.,4.8,5.6,6.4]):
 for offset in range(N):
  x=np.arange(N); profile=lambda h:np.round((.8+h*np.maximum(0,1-x/(N*.78)))/.4)*.4
  a=profile(depth);b=np.roll(profile(1.2 if depth<=1.6 else .8),offset)
  H=np.array([a,b]);f,d=mode(H,gap)
  tile=H[:,np.arange(64)%N]
  tile=np.round(tile,3)
  mass=.00124*51.2*(49.6*tile.mean(axis=1).sum()+1.6*(gap+tile[1].mean()))
  if mass<=10 and f[0]>.18:cases.append((float(f[0]-.12*f[2]),N,depth,gap,offset,tile.tolist()))
cases.sort(reverse=True)
candidates=[]
for N in sorted(set(i[1] for i in cases)):
 group=[c for c in cases if c[1]==N]
 for gap in (4.,4.8,5.6,6.4):
  cand=[c for c in group if c[3]==gap]
  if cand:candidates.append(cand[0])
save('E1-shortlist',candidates)
def configure(sel):
 D['gap']=sel[3];D['profiles']['trained']=sel[-1];D['profiles']['mirror']=[v[::-1] for v in sel[-1]]
rows=[]
for i,c in enumerate(candidates):
 configure(c)
 ref,out=solve(.4,5.6,42,.56,('empty','trained'))
 assert out['mass_g_proxy']<10.001
 out.update(index=i,period=c[1],depth=c[2],gap=c[3],shift=c[4],proxy=c[0])
 rows.append(out);table('E1-search',rows)
best=max(rows,key=lambda r:r['Fx']-.025*abs(r['Ty']))
configure(candidates[best['index']]);D['refined']=True;D['period']=best['period'];D['selection']=best['index']
save('finalist',D);print('selected',best,flush=True)
checks=[]
for args in [(.2,5.6,66,.56,('empty','trained','mirror')),(.2,8.,66,.44,('empty','trained')),(.4/3,5.6,64,.56,('empty','trained','ramp','flat'))]:
 for result in solve(*args):checks.append(result)
 table('E1-validation',checks)

