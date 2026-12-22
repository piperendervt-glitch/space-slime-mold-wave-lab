"""Conservation, physical response separation, transfer and replay regressions."""
import csv, json, math
import numpy as np
from body import (BASE,GENES,LOW,HIGH,force,MASS,I,T0,F0,ABS,P0,EPS,SIGMA,W,DEG,
                  equilibrium,advance,split,tables)
from train import HERE,STAGES,case_run

def read(name):
    with (HERE/name).open(encoding='utf8') as fp:
        return list(csv.DictReader(fp))

def check():
    data=json.loads((HERE/'results.json').read_text(encoding='utf8'))
    candidates=read('training.csv')
    trials=read('trials.csv')
    matrix=read('retests.csv')
    refinement=read('refinement.csv')
    assert [s['id'] for s in data['stages']]==list(STAGES)
    assert (len(candidates),len(trials),len(matrix),len(refinement))==(432,72,171,72)
    assert all(v['base_pass']==v['refined_pass'] for v in refinement)
    prior=BASE
    tab=tables()
    for i,s in enumerate(data['stages']):
        gg=lambda row:np.array([float(row[j]) for j in GENES])
        a=candidates[24*i:24*(i+1)]
        assert np.array_equal(gg(a[0]),prior)
        assert sum(int(row['selected']) for row in a)==1
        best=min(a,key=lambda row:float(row['train_cost']))
        assert int(best['selected'])==1 and s['trainAfter']<=s['trainBefore']
        g=np.array(s['genes'])
        assert np.array_equal(g,gg(best)) and np.all(g>=LOW) and np.all(g<=HIGH)
        prior=g
        checks=[v for v in matrix if int(v['design'])==s['id']]
        assert len(checks)==i+1 and s['retest']==[bool(int(v['pass_both'])) for v in checks]
        assert all(int(v['pass_both'])==int(v['pass_2'])*int(v['pass_3']) for v in checks)
        assert s['passed']==all(c['passed'] for c in s['cases'][2:])==s['retest'][-1]
        for j,c in enumerate(s['cases']):
            r=trials[4*i+j]
            assert r['condition']==c['name'] and int(r['passed'])==int(c['passed'])
            assert c['split']==('訓練' if j<2 else '検証')
            arr=np.array(c['samples'])
            assert np.isfinite(arr).all() and np.all(np.diff(arr[:,0])>0)
            assert abs(c['metrics']['end']-arr[-1,7])<2e-6
            if s['id']>=27:
                measured=np.linalg.norm(arr[:,1:4]-arr[:,4:7],axis=1)
                assert np.max(abs(measured-arr[:,7]))<.002
        # Passive photon momentum bound for all retained designs across
        # incidence, thermal history, cold starts and both sides.
        for angle in range(-180,181,6):
            a=angle*DEG
            for temp in (T0-2,T0,T0+2):
                fx,fy,moment=force(g,tab,1.,a,temp)
                inc=F0*abs(math.cos(a))
                assert math.hypot(inc-fx,fy)<=inc*(1-ABS)+1.e-20
                assert abs(moment)<=W*inc
        assert force(g,tab,0.,.7,222.)==(0.,0.,0.)
        # Local thermal energy: dU/dt at state T equals absorbed minus emitted.
        for f in (.95,1.05):
            eq=equilibrium(f,.07)
            dt=.002
            derivative=(advance(g,T0,eq,dt)-T0)*g[7]/dt
            expected=ABS*P0*f*math.cos(.07)-2*EPS*SIGMA*W**2*T0**4
            assert abs(derivative-expected)<3.e-7
    # Independent uniform-acceleration solution. A locked plate must stay on
    # its force ray. Absolute displacement cannot alter uniform illumination.
    g=np.array(data['stages'][1]['genes'])
    _,_,_,path=case_run(16,g,tab,3,1)
    t=path[-1,0]
    np.testing.assert_allclose(path[-1,1:3],.5*t*t*path[0,10:12]*1e-9/MASS,rtol=1e-10)
    assert abs(path[-1,8])<1.e-12
    # Same illumination, opposite history. A memory-disabled specimen can't discriminate.
    controls=read('controls.csv')
    assert len(controls)==30
    for s in (21,22,25,26):
        runs=[r for r in controls if int(r['stage'])==s]
        assert [int(r['passed']) for r in runs]==[1,1,0,0]
        if s in (21,22):
            assert float(runs[0]['end_Ft_nN'])*float(runs[1]['end_Ft_nN'])<0
            assert abs(float(runs[2]['end_Ft_nN'])-float(runs[3]['end_Ft_nN']))<1.e-8
    print('PASS inheritance, optics, thermal balance, kinetics, holdouts, memory controls and replay')

if __name__=='__main__':
    check()
