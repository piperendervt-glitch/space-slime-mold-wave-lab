"""Verify WebGL telemetry for all eight vectors in each coordinate frame."""
from qa import *
import math
with sync_playwright() as pw:
 b=browser(pw)
 p,errors=load(b,390,844)
 js=p.evaluate
 js("flight.preset('base');flight.seek(450,0)")
 r=js("flight.status().row")
 keys=dict(solar=('Fsolar',1e9),beam=('Fbeam',1e9),sum=('sum',1e9),force=('F',1e9),torque=('tau',1e12),velocity=('v',1000),position=('d',1000),spin=('w',180/math.pi))
 r['sum']=[a+b for a,b in zip(r['Fsolar'],r['Fbeam'])]
 n=0
 err=[]
 for frame in ('orbit','inertial','body'):
  for key,(k,fac) in keys.items():
   data=js("([kind,frame])=>flight.vectors({kind,frame,seconds:300,forecast:true,axes:true})",[key,frame])
   assert data['before']==300 and data['after']==300 and data['t']==450
   cur=data['current'][0]
   assert cur['key']==key
   ref=[x*fac for x in r[k]]
   err.append(abs(cur['magnitude']-math.hypot(*ref))/max(1e-18,math.hypot(*ref)))
   if (frame=='body' and key in ('torque','spin')) or (frame=='inertial' and key not in ('torque','spin')):
    assert math.dist(cur['xyz'],ref)<1e-10
   n+=1
  v=js("frame=>flight.vectors({kind:'light',frame,forecast:false})",frame)
  assert v['after']==0
  s,f,g=[z['xyz'] for z in v['current']]
  assert math.dist([x+y for x,y in zip(s,f)],g)<1e-10
 js('flight.seek(0,0)')
 assert js('flight.vectorStatus().before')==0
 js('flight.seek(1020,0)')
 assert js("flight.vectors({kind:'sum',seconds:900}).before")==600
 assert max(err)<1e-12
 assert not errors,errors
 print('PASS',n,'vector/frame combinations. Peak relative magnitude error',max(err),'and 3 vector sums verified. History clipping OK.')
 b.close()
