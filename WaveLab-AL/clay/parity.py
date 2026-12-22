"""Compare the offline JS flock integrator with the frozen SW36/SW43 model."""
from pathlib import Path
import argparse
import csv
import io
import json
import subprocess
import sys
import numpy as np
from numba import njit

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent/'adaptive'))
import core
from maneuver import alloc

INHERITED=np.asarray(json.loads((core.ROOT/'inherited.json').read_bytes())['params'])

@njit(cache=True)
def compare(p,v,w,h,mass,watts,sun):
    """Use SW37 logic. Make the reference acceleration follow the chosen flux."""
    n=len(p)
    cmd,acc,forces,links,near,counts,tx,light,roles,cut=alloc(n)
    summary=np.zeros((73,4))
    values=np.zeros((73,n,11))
    adj=np.zeros((73,n,n),np.bool_)
    gap=1e12
    rms=err=peak=energy=0.
    connected=n
    for tick in range(86400//h+1):
        t=h*tick
        core.power(p,light)
        light*=sun
        for j in range(n):tx[j]=min(.01*light[j],watts*.001)
        d=core.interact(p,v,mass,tx,w,cmd,acc,links,near,counts,cut)
        gap=min(gap,d)
        if t>=79200 or t%1200==0:
            e,s,unused=core.metrics(v,near,links)
            largest=0
            for j in range(n):
                largest=max(largest,np.sum(core.component(links,j)))
                if largest==n:break
            if t>=79200:
                err=max(err,e)
                rms=max(rms,s)
                connected=min(connected,largest)
            if t%1200==0:
                k=t//1200
                summary[k,0]=d;summary[k,1]=e;summary[k,2]=s;summary[k,3]=largest
                values[k,:,:3]=p
                values[k,:,3:6]=v
                values[k,:,6]=tx*1000.
                values[k,:,7]=light
                adj[k]=links
        # core.apply subtracts a full-flux neutral component. Adjust only the
        # frame, keeping absolute photon forces and available energy unchanged.
        acc[:,2]+=(1.-sun)*core.P0/(core.C*mass)
        dt=0 if t==86400 else h
        peak=max(peak,core.apply(p,v,acc,cmd,light,tx,mass,dt,forces))
        energy+=sum(tx)*dt
        if t%1200==0:values[t//1200,:,8:11]=forces
    return summary,values,adj,(gap,err,rms,connected,peak,energy)


def check_case(c,actual):
    p,v=np.asarray(c['p'],float),np.asarray(c['v'],float)
    n=len(p)
    w=np.tile(INHERITED if c['policy']=='sw43' else core.BASE,(n,1))
    watts=0. if c['policy']=='off' else c['watts']
    mass=core.MASS*(3 if c['kind']=='cross3' else 6)
    summary,values,adj,totals=compare(p,v,w,c['h'],mass,watts,c['sun'])
    gap,err,rms,connected,_,_=totals
    passed=gap>=2.5 and err<=1.25 and rms<=30 and connected==n
    assert passed==actual['passed'],(c['id'],actual['reason'])
    fields=('gap','err','rms','connected','peakShare','txJ')
    np.testing.assert_allclose([actual[k] for k in fields],totals,rtol=1e-10,atol=1e-10)
    f=actual['frames']
    np.testing.assert_allclose([[a[key] for key in fields[:4]] for a in f],summary,rtol=1e-10,atol=1e-10)
    assert len(f)==73
    for j,frame in enumerate(f):
        assert frame['t']==1200*j
        assert frame['links']==[[int(b),int(a)] for a,b in zip(*np.tril(adj[j],-1).nonzero())]
    for key,cols in [('p',slice(0,3)),('v',slice(3,6)),('tx',6),('light',7),('f',slice(8,11))]:
        np.testing.assert_allclose([a[key] for a in f],values[:,:,cols],rtol=1e-10,atol=1e-11)
    delta=np.max(np.abs(np.array([a['p'] for a in f])-values[:,:,:3]))
    row={k:c[k] for k in ('id','kind','policy')}
    row.update(step_s=c['h'],sun_factor=c['sun'],request_mW=watts)
    row['members']=n
    row['passed']=int(passed)
    names=('min_gap_m','max_tail_error_m','max_tail_rms_um_s','min_tail_largest_group','peak_motion_fraction','total_tx_J')
    row.update({k:round(float(x),8) for k,x in zip(names,totals)})
    return row,delta


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--write',action='store_true',help='Regenerate the nominal validation snapshot')
    args=parser.parse_args()
    proc=subprocess.run(['node','swarm.test.cjs','--json'],cwd=HERE,stdout=subprocess.PIPE,check=True)
    checks=[check_case(*json.loads(line)) for line in proc.stdout.splitlines()]
    rows=[x[0] for x in checks]
    assert len(rows)==55
    data=io.StringIO()
    table=csv.DictWriter(data,fieldnames=list(rows[0]),lineterminator='\n')
    table.writeheader()
    table.writerows(rows)
    snapshot=HERE/'swarm-validation.csv'
    if args.write:snapshot.write_bytes(data.getvalue().encode())
    assert snapshot.read_text(encoding='utf-8')==data.getvalue()
    print('SW36/SW43 JS vs Python OK,',len(checks),'runs,',len(rows)*73,'frames,',
          'max position delta (m)',max(x[1] for x in checks))

if __name__=='__main__':main()
