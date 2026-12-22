"""Independent checks of the spatial motion, geometry, communication and replay data."""
import csv,json,hashlib,tempfile,shutil
import heritage
from pathlib import Path
from math import isclose
import numpy as np
from scipy.spatial import ConvexHull
import intro,shapes as s,avoid
from links import C,SUN,AREA,FRACTION
ROOT=Path(__file__).resolve().parent

def rows(name):
    with (ROOT/(name+'.csv')).open(encoding='utf8',newline='') as f:
        return list(csv.DictReader(f))

def dynamics():
    lo,hi,side=s.BOUNDS
    unit=SUN*AREA/C
    mass=s.solar.MASS
    neutral=s.solar.BASE/mass
    assert lo+neutral>0 and lo<0<hi
    for shape in ('tetra','cube','shell','twins'):
        q,p,v,cal=s.initial(shape,s.SEEDS[0],.06)
        assert np.linalg.matrix_rank(q-q.mean(0))==3
        if shape=='cube':assert isclose(ConvexHull(q).volume,s.EDGE**3,rel_tol=1.e-11)
        split=shape=='twins'
        def sim(x,y,m,hours):
            return s.integrate(q,x.copy(),y.copy(),cal,*s.POLICY[m],s.limits(m),30,hours*s.H,True,
                               s.BOUNDS,split,False,False,30)[1]
        # No signal = no steering before the timed sequence begins.
        coast=sim(p,v,'off',4)
        times=np.arange(len(coast))[:,None,None]*30
        assert np.allclose(coast[:,:,:3],p+v*times,rtol=0.,atol=1.e-10)
        d=sim(p,v,'active',60 if split else 30)
        acc=d[:-1,:,6:9]
        assert abs(acc[:,:,:2]).sum(axis=2).max()<=side*(1+1.e-13)
        assert lo<=acc[:,:,2].min()<=acc[:,:,2].max()<=hi
        # Restore the reference acceleration. Momentum of the incident beam
        # less the outgoing momentum equals the per-body impulse rate.
        full=acc+[0,0,neutral]
        scattering=[0,0,unit]-full*mass
        assert np.linalg.norm(scattering,axis=2).max()<.80*(1.-FRACTION)*unit
        ref_v=np.arange(len(d))[:,None,None]*30*np.array([0,0,neutral])
        assert np.allclose(mass*np.diff(d[:,:,3:6]+ref_v,axis=0),30*full*mass,atol=1.e-17,rtol=0)
        assert np.allclose(np.diff(d[:,:,:3],axis=0),15*(d[:-1,:,3:6]+d[1:,:,3:6]),atol=1.e-13,rtol=0)
        # A common translation and velocity do not enter a relative controller.
        offset=np.array([12.,-3.,4.])
        vel=np.array([.0001,.0002,-.00003])
        shifted=sim(p+offset,v+vel,'active',4)
        assert np.max(abs(shifted[:,:,:3]-d[:len(shifted),:,:3]-offset-times*vel))<1.e-8

def replays():
    data=json.loads((ROOT/'results.json').read_text(encoding='utf8'))['stages']
    labels=rows('summary')
    assert [z['id'] for z in data]==[17,18,19,20,21]
    assert len(labels)==sum(len(s['cases']) for s in data)==39
    lo,hi,side=s.BOUNDS
    for stage in data:
        for c in stage['cases']:
            row=labels.pop(0)
            assert c['key']==row['key'] and int(c['passed'])==int(row['passed'])
            frames=c['frames']
            assert frames[0]['t']==0 and all(f['t']>g['t'] for g,f in zip(frames,frames[1:]))
            assert frames[-1]['value']==float(row['endpoint'])
            n=int(row['count'])
            for f in frames:
                for field in ('p','v','force'):
                    a=np.asarray(f[field])
                    assert a.shape==(n,3) and np.isfinite(a).all()
                assert len(f['alive'])==n
                assert all(0<=i<j<n and f['alive'][i] and f['alive'][j] for i,j in f['links'])
                force=np.array(f['force'])*1e-9
                assert (np.abs(force[:,:2]).sum(axis=1)<=side*s.solar.MASS+1.1e-15).all()
                assert np.all(force[:,2]>=s.solar.BASE+s.solar.MASS*lo-1.e-15)
                assert np.all(force[:,2]<=s.solar.BASE+s.solar.MASS*hi+1.e-15)
                if stage['id'] in (19,20):
                    assert abs(np.sqrt(np.sum((np.array(f['p'])-f['slots'])**2)/n)-f['value'])<2e-5
    ctrl,test=data[2]['cases'][-2:]
    assert ctrl['frames'][0]['p']==test['frames'][0]['p']
    assert ctrl['frames'][0]['v']==test['frames'][0]['v']
    assert all(p[2]==0. for f in ctrl['frames'] for p in f['p'])
    assert not ctrl['passed'] and test['passed']
    assert all(p[2]==0. for p in test['frames'][0]['v'])
    # Independent measure of true 3D rank; the initial XY projection
    # and the same plane after camera rotation both have zero hull volume.
    assert np.linalg.matrix_rank(test['frames'][0]['p'])==2
    p=np.array(test['frames'][-1]['p'])
    assert abs(ConvexHull(p).volume-729)<3.
    assert float(rows('depth')[-1]['hull_volume_m3'])>726.
    shapes=rows('shapes')
    assert len(shapes)==480
    assert all(r['passed']==r['fine_passed'] and float(r['contact_detect_s'])<0 for r in shapes)
    assert all(float(r['peak_xy_ratio'])<=1.000000000001 and float(r['peak_z_ratio'])<=1.000000000001 for r in shapes)
    assert all(r['passed']==str(int(r['variant']=='flat')) for r in shapes if r['variant'].startswith('flat'))
    failures=rows('avoid')+rows('avoid-stress')
    assert len(failures)==101
    assert all(r['passed']==r['half_dt_passed'] and r['unsafe']==r['half_dt_unsafe'] and
               r['contact_alert']==r['half_dt_contact'] for r in failures)

def retention():
    heritage.audit()
    heritage.checked(ROOT/'shapes.csv',heritage.LEGACY_HASH)
    data=json.loads((ROOT/'results.json').read_text(encoding='utf8'))
    stage=data['stages'][3]
    cases=stage['cases'][5:]
    stage['cases']=stage['cases'][:5]
    original=json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n'
    assert hashlib.sha256(original.encode()).hexdigest()=='44c90cc235a7139719d876130855ffbc8bd46eeadd94a12db34a6e8db2e6920a'
    assert len(cases)==8
    for group in (cases[:4],cases[4:]):
        assert [c['passed'] for c in group]==[False,True,True,False]
        for c in group:
            for field in ('p','v'):
                assert c['frames'][0][field]==group[0]['frames'][0][field]
    with tempfile.TemporaryDirectory() as tmp:
        clone=Path(tmp)/'frozen'
        shutil.copytree(heritage.RELEASE,clone)
        try:
            heritage.generate(clone)
        except FileExistsError:pass
        else:raise AssertionError('existing output overwritten')
        heritage.audit(clone)
        node=clone/'v1.json'
        node.write_bytes(node.read_bytes()+b' ')
        for verify in (lambda: heritage.audit(clone),lambda: heritage.branch(clone,2)):
            try:verify()
            except ValueError:pass
            else:raise AssertionError('changed parent accepted')


if __name__=='__main__':
    retention()
    intro.check()
    dynamics()
    avoid.check()
    replays()
    print('PASS SW17-21: 39 replays, 3D rank, momentum bounds, invariance and 581 paired runs')
