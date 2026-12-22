"""Independent scalar and budget checks, immutable parent, and saved verdict regression."""
import math
from core import *

def rows(name):
    with (ROOT/(name+'.csv')).open(encoding='utf8') as f:
        return list(csv.DictReader(f))

def physical():
    # Geometric union, including two coincident upstream silhouettes.
    p=np.array([[0.,0.,0.],[0.,0.,2.],[SIDE/2,0.,4.],[SIDE*4,0.,6.]])
    l=np.zeros(4)
    power(p,l)
    np.testing.assert_allclose(l/P0,[1.,0.,.5,1.],atol=1e-14)
    m=3*MASS
    cmd,acc,F,links,near,count,tx,l,roles,cut=arrays(4)
    w=np.tile(BASE,(4,1))
    v=np.zeros_like(p)
    interact(p,v,m,tx,w,cmd,acc,links,near,count,cut)
    assert not links.any() and not cmd.any()
    np.testing.assert_allclose(np.sum(acc,axis=0),0.,atol=1.e-26)
    for i in range(4):
        expected=np.zeros(3)
        for j in range(4):
            if i!=j:
                d=p[j]-p[i]
                expected+=G*m*d/np.linalg.norm(d)**3
        np.testing.assert_allclose(acc[i],expected,atol=1.e-26)
    # Uniform acceleration is removed from local trajectories, never from logged light forces.
    acc[:]=0.;l[:]=P0;tx[:]=WATT
    before=p.copy()
    apply(p,v,acc,cmd,l,tx,m,30.,F)
    np.testing.assert_array_equal(p,before)
    np.testing.assert_allclose(F[:,2],P0*1.e9/C)
    # Reconstruct photon momentum from independently known requested direction.
    cmd[:]=[[1.,2.,-3.],[0.,0.,1.],[-1.,0.,0.],[0.,0.,-1.]]
    l[-1]=tx[-1]=0.
    apply(p,v,acc,cmd,l,tx,m,30.,F)
    impulse=F*1.e-9
    impulse[:,2]-=l/C
    expected=cmd/np.linalg.norm(cmd,ord=1,axis=1)[:,None]*l[:,None]*MOVE_SHARE/C
    np.testing.assert_allclose(impulse,expected,atol=1.e-23)
    assert np.min(F[:,2])>=0 and np.all(np.sum(abs(impulse),axis=1)*C+tx+ARM_SHARE*l<=l+1e-14)
    assert abs(math.sqrt(APERTURE*WATT/(4*pi*DETECT))-RANGE)<1.e-11

def local():
    for nr in (37,38,39,41,42,43):
        trials=rows(f'sw{nr}-trials')
        stats=rows(f'sw{nr}-counts')
        assert len(stats)=={37:10,38:8,39:10,41:8,42:10,43:28}[nr]
        for r in trials:
            assert float(r['budget'])<=MOVE_SHARE+1e-14
            assert float(r['tx_J'])>=0
            assert 0<=float(r.get('min_lit',r.get('minimum_lit')))<=1
            if int(r['passed']):
                assert float(r['gap_m'])>=2.5
                assert float(r.get('tail_error_m',r.get('last_nearest_error_m')))<=1.25
                assert float(r.get('tail_um_s',r.get('rms_um_s')))<=30
                assert int(r.get('tail_connected',r.get('min_connected_tail')))==8
                if nr==38:assert float(r['closest_obstacle_m'])>=5.5 and min(float(r[k]) for k in ('side_A','side_B'))>0
                if nr==39:assert 0<float(r['first_contact_s'])<float(r['first_radio_s'])<=float(r['uplink_s'])
                if nr==41:assert float(r['max_split_s'])>=7200 and float(r['reunion_s'])>float(r['first_split_s'])
                if nr==42 and r['mode']=='2':assert r['first_scout']!=r['last_scout'] and int(r['all_cued_s'])>=14400
        for s in stats:
            batch=[r for r in trials if r['shape']==s['shape'] and r['mode']==s['mode']
                   and (nr!=43 or int(s['spread'])==int(int(r['seed'])>=43200))]
            assert len(batch)==int(s['n'])*2 and s['changed']=='0'
            assert all(a['h']=='60' and b['h']=='30' and (a['seed'],a['passed'])==(b['seed'],b['passed'])
                       for a,b in zip(batch[::2],batch[1::2]))
            assert sum(int(r['passed']) for r in batch[1::2])==int(s['passed'])
    x=json.loads((ROOT/'inherited.json').read_bytes())
    assert x['parent_sha256']==PARENT_HASH
    assert len(set(x['train']+x['held_out']+x['scatter']))==72
    trace=rows('sw43-history')
    frozen={(r['seed'],r['node']):float(r['gain']) for r in trace if r['seconds']=='43200'}
    assert len(frozen)==64 and x['gain']==np.median(list(frozen.values()))
    assert all(float(r['gain'])==frozen[r['seed'],r['node']] for r in trace if int(r['seconds'])>=43200)
    w=BASE.copy();w[1:4]*=x['gain']
    np.testing.assert_array_equal(x['params'],w)
    assert len(rows('large-trials'))==81 and len(rows('large-steps'))==45
    assert not any(int(r['changed']) for r in rows('large-steps'))

def solar():
    trials=rows('sun-trials')
    assert len(trials)==256 and len(rows('sun-steps'))==128
    assert not any(r[x]!='False' for r in rows('sun-steps') for x in ('orbit_changed','group_changed','verdict_changed'))
    for s in rows('sun-summary'):
        batch=[r for r in trials if all(r[k]==s[k] for k in ('policy','years','step_s'))]
        assert len(batch)==int(s['trials'])==8
        for k in ('group_ok','orbit_ok','passed'):
            assert sum(r[k]=='True' for r in batch)==int(s[k])
        for r in batch:
            assert (r['passed']=='True')==(r['group_ok']==r['orbit_ok']=='True')
            assert (r['orbit_ok']=='True')==(float(r['peak_m'])<=100000)
            assert float(r['total_tx_J'])<=N*WATT*float(r['years'])*365.25*DAY+1e-6

def viewer():
    stages=json.loads((ROOT/'records.json').read_bytes())['stages']
    assert [s['id'] for s in stages]==list(range(37,45))
    keys=set()
    for s in stages:
        for c in s['cases']:
            assert c['key'] not in keys
            keys.add(c['key'])
            frames=c['frames']
            assert frames[0]['t']==0 and all(a['t']<b['t'] for a,b in zip(frames,frames[1:]))
            for f in frames:
                assert np.isfinite(f['p']).all() and np.isfinite(f['value'])
                if 'f' in f:assert np.isfinite(f['f']).all() and len(f['f'])==len(f['p'])
                if 'links' in f:
                    assert len(f['levels'])==len(f['links'])
                    assert all(f['alive'][i] and f['alive'][j] for i,j in f['links'])
    assert len(keys)==53

if __name__=='__main__':
    physical();local();solar();viewer()
    print('SW37-44 checks passed')
