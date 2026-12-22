"""Physics sanity, replay consistency, and independent Kepler reference tests."""
import csv, json, math, sys
from pathlib import Path
import numpy as np
from dynamics import (AU,GM,C,DEG,POWER,F0,MASS,WIDTH,I,A0,D,DAYS,LIMIT,T0,
                      response,integrate,laminate,heat_step)
from study import ALL,TRAIN,TEST,ROOT,grade,run,PARAM
from optics import tables
from approach import crossings

def read(file):
    with (ROOT/file).open(encoding='utf8') as f:
        return list(csv.DictReader(f))


def audit():
    winners=np.array(json.loads((ROOT/'winners.json').read_text()))
    train=read('training.csv')
    assert len(train)==28+32+12*12 and not (TRAIN.keys() & TEST.keys())
    for stage in (11,13,14):
        entries=[r for r in train if int(r['stage'])==stage]
        answer=min(entries,key=lambda r:float(r['cost']))
        assert np.allclose([float(answer[p]) for p in PARAM],winners[stage-9],atol=1e-10)
    assert np.array_equal(winners[1],winners[2]) and np.array_equal(winners[2],winners[3])
    data=json.loads((ROOT/'results.json').read_text(encoding='utf8'))
    records=read('trials.csv')
    prec=read('precision.csv')
    assert len(records)==len(prec)==6*len(ALL)
    assert all(r['grade30']==r['grade15'] for r in prec)
    assert max(float(r['difference_m']) for r in prec)<150.
    for i,r in enumerate(records):
        j=int(r['stage'])-9
        s=data['stages'][j]
        c=s['cases'][i%len(ALL)]
        assert s['id']==j+9 and c['name']==ALL[r['case']][0] and c['status']==r['result']
        assert c['split']==('検証' if r['case'] in TEST else '訓練')
        assert len(c['samples'])==421
        last=c['samples'][-1]
        assert last[0]==DAYS
        assert abs(1000*math.hypot(*last[4:6])-float(r['end_m']))<.001
        assert math.isclose(c['peak_km']*1000,float(r['peak_m']),abs_tol=.0001)
        assert max(math.hypot(*point[4:6]) for point in c['samples'])<=c['peak_km']+.00001
        if j>=3:
            residual=float(r['absorbed_dynamic_J'])-float(r['emitted_dynamic_J'])-float(r['stored_J'])
            assert abs(residual)<.01
        assert abs(float(r['mechanical_J'])) < .001*float(r['incident_J'])
        if r['case']=='phase':
            assert abs(float(r['end_m'])-150000)<1e-3
        if r['case']=='nominal':
            assert float(r['peak_m'])<1e-3
    # Independent solution: perturbed tangential velocity, inverse-square central
    # field, Kepler eccentric anomaly starting at perihelion. No optical thermal term.
    for stage in (9,10):
        g=winners[stage-9]
        tab=laminate(stage,g)
        v0=math.sqrt(GM/AU-tab[180,1,0]*AU*A0)
        elements,_=run(stage,g,'fast_push',90,tab=tab)
        e=(1+.001/v0)**2-1
        a=AU/(1-e)
        mean=(v0/AU)*(1-e)**1.5*DAYS*D
        eccentric=mean
        for _ in range(5):
            eccentric=mean+e*math.sin(eccentric)
        difference=math.hypot(a*(math.cos(eccentric)-e)-AU*math.cos(v0/AU*DAYS*D),
                              a*math.sqrt(1-e*e)*math.sin(eccentric)-AU*math.sin(v0/AU*DAYS*D))
        assert abs(elements[1]-difference)<.02, (stage,elements[1],difference)
    # Checks against independently chosen initial states, not used for training.
    for i,g in enumerate(winners):
        stage=i+9
        tab=laminate(stage,g)
        cr,ct,moment=response(tab,stage,0.,T0,g[3])
        assert 0.<cr<=2 and abs(ct)+abs(moment)<1e-14
        if stage>=13:
            for angle in (-.15,.15):
                assert response(tab,stage,angle*DEG,T0,g[3])[2]*angle<0
        if stage>=10:
            for deg in range(-180,181,3):
                for temp in (T0-2,T0,T0+2):
                    cr,ct,_=response(tab,stage,deg*DEG,temp,g[3])
                    projection=abs(math.cos(deg*DEG))
                    assert math.hypot(projection-cr,ct)<=.8*projection+1.e-12
    curves=crossings(winners[3])[1]
    assert all(f*t>0 and fi==0 for v,_,t,fi,f in curves)
    drag=read('sensitivity.csv')
    assert len(drag)==41
    assert all(r['result']=='離脱' for r in drag if r['variant']=='10_years')
    print('PASS 90 orbit cases, thermal budget, optical bound, orbital phase symmetry, Kepler and sensitivity tests')


if __name__=='__main__':
    audit()
