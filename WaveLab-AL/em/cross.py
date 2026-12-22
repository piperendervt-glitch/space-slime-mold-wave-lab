"""E2. Four spatial sectors of the finalist facing outwards, including two straight rails.
Displacement is that of the body, not the source. No attitude or time integration."""
from external import *
import sys
sys.path.insert(0,str(R.parent))
from design import table
D.update(json.loads((R/'finalist.json').read_text()))
rows=[]
for step,points in [(.4,[(0,0),(-5,0),(5,0),(0,-5),(0,5),(-5,5),(5,-5)]),(.2,[(0,0),(-5,0),(5,0),(0,-5),(0,5)])]:
 for x,y in points:
  vac,a=solve(step,5.6,52,.56,('empty','trained'),offset=(x,y),radial=True)
  rows.append(dict(offset_x=x,offset_y=y,dot_nNmm=x*a['Fx']+y*a['Fy'],**a))
  table('E2-Maxwell',rows)
print('restoring samples',sum(a['dot_nNmm']<0 for a in rows),'out of',len(rows)-2)
