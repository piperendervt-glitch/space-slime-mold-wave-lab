"""SW30–33. Miniaturization, separate optical responses and held-out spin tests."""
from body import *
import csv, json, subprocess
from pathlib import Path
ROOT=Path(__file__).resolve().parent
SIZES=[(.05,.010),(.025,.0025),(.025,.00125),(.0125,.000625)]
NAMES=['三軸交差','立方体']
DURATION=21600
STEP=10

def save(out,name,rows):
    with (out/name).open('w',encoding='utf8',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]),lineterminator='\n')
        w.writeheader()
        w.writerows(rows)

def short(out,stages):
    (out/'records.json').write_text(json.dumps(dict(stages=stages),ensure_ascii=False,
        allow_nan=False,separators=(',',':'))+'\n',encoding='utf8',newline='\n')

def shape_count(i):
    return (3,6)[i]

def stage(n,title,cases):
    return dict(id=n,name=title,metric='＋Z からの傾き',unit='°',cases=cases)

def clean(v):
    return [float('%.8g'%x) for x in v]

def shot(kind,case,desc,initial,offset,net,spec=(SIDE,MASS),flux=SUN,time=DURATION,h=STEP,kick=(0.,0.,0.)):
    a,mp=spec
    size=shape_count(kind)
    every=max(1,int(time//(h*120)))
    data,peak,tail,speed,settle,torque=attitude(kind,a,mp,initial,offset,flux,net,time,h,every,kick)
    assert data[-1,0]==time
    assert np.max(np.abs(np.linalg.norm(data[:,1:5],axis=1)-1))<1e-12
    assert np.all(data[:,11]>=0)
    assert np.all(np.linalg.norm(data[:,8:11],axis=1)*1e-12<=data[:,11]/C*(.05*a+np.linalg.norm(offset))+1e-17)
    result=dict(shape=SHAPES[kind],test=case,side_mm=a*1000,g=1000*size*mp,
        dx_um=offset[0]*1e6,dy_um=offset[1]*1e6,dz_um=offset[2]*1e6,
        input_W=data[0,11],initial_accel_um_s2=data[0,11]/C/mp/size*1e6,
        initial_alpha_urad_s2=np.linalg.norm(data[0,8:11])*1e-6/inertia(kind,a,mp),
        peak_deg=peak,end_deg=data[-1,12],last20_deg=tail,last20_urad_s=speed,
        settled_s=settle if settle<=time else -1,peak_torque_nNmm=torque,
        passed=int(tail<=1 and speed<=5))
    frames=[]
    for row in data:
        frames.append(dict(t=int(row[0]),p=[[0.,0.,round(row[14],9)]],q=[clean(row[1:5])],
            tau=[clean(row[8:11])],f=[[0.,0.,round(row[11]*1e9/C,9)]],n=[clean(row[16:19])],
            value=round(row[12],7),note=f'受光 {row[11]:.3f} W　傾きの変化率 {row[13]:.2f} µrad/s'))
    passed=bool(result['passed'])
    replay=dict(key=SHAPES[kind]+'-'+case,label=NAMES[kind]+' / '+desc,
        description=f'{desc}。照度 {flux:.1f} W/m²。初期傾き {data[0,12]:.2f}°。重心ずれ (µm) '+', '.join(f'{v*1e6:.2f}' for v in offset)+'。'+('2 時間に外乱 Δω (µrad/s) '+', '.join(f'{x:.1f}' for x in kick)+'。' if any(kick) else ''),
        criterion='終盤 20% を通じて傾き 1° 以下、機体の ＋Z 軸の方向変化率 5 µrad/s 以下。軸まわりの自転は採点外。',
        coords='外光は ＋Z。重力なし。重心に追従し、位置とベクトルは実験室系。',beam=[0,0,1],
        shape=SHAPES[kind],side=a*1000,grams=mp*size*1000,threshold=1.,passed=passed,
        reason='終盤の軸方向を維持' if passed else '傾きまたは角速度が範囲外',
        stats={'最大の傾き':f'{peak:.4f}°','終盤の最大傾き':f'{tail:.4f}°',
        '終盤の最大方向変化率':f'{speed:.4f} µrad/s','重心の移動':f'{data[-1,14]:.4g} m',
        '最大トルク':f'{torque:.6g} nN·mm'},frames=frames)
    return result,replay

def optical_check(out):
    vectors=np.random.default_rng(30100).normal(size=(128,3))
    vectors=np.concatenate((vectors,np.eye(3),np.ones((1,3))))
    vectors/=np.linalg.norm(vectors,axis=1,keepdims=True)
    compare="""const O=require('../assembly/optical.js'),v=JSON.parse(require('fs').readFileSync(0,'utf8'));
    console.log(JSON.stringify(['cross3','cube'].map(s=>v.map(k=>O.solve(s,k,0,400).detail.map(p=>p.direct)))))"""
    ref=json.loads(subprocess.check_output(['node','-e',compare],input=json.dumps(vectors.tolist()).encode(),cwd=ROOT))
    cases=[]
    for kind in range(2):
        for d,r in zip(vectors,ref[kind]):
            if kind:r=np.sum(np.array(r).reshape(3,2),axis=1)
            v=np.array(direct(kind,*abs(d)))
            err=max(abs(v-r))
            assert err<1e-12 and 0.<sum(v)<=np.sqrt(3)+1e-12
            cases.append(dict(shape=SHAPES[kind],kx=d[0],ky=d[1],kz=d[2],x=v[0],y=v[1],z=v[2],max_error=err))
    save(out,'projection.csv',cases)
    return max(u['max_error'] for u in cases)

def scale(out):
    print('SW30 max area discrepancy',optical_check(out),flush=True)
    rows=[];cases=[]
    for kind in range(2):
        for j,(a,mp) in enumerate(SIZES):
            for dx in (0.,2.,20.,100.):
                desc=f'{a*1000:g} mm・{shape_count(kind)*mp*1000:g} g・偏心 {dx:g} µm'
                r,c=shot(kind,f's{j}-{int(dx)}',desc,setup(),np.array([dx*1e-6,0.,0.]),blank(),(a,mp),time=3600,h=2)
                rows.append(r)
                if dx==2. or (j==1 and dx==0):cases.append(c)
                if dx==0.:assert r['peak_deg']==0.
        z=rows[-16:]
        for j,(ar,wr) in enumerate(zip([1,1,2,1],[1,4,8,16])):
            for k in (1,2,3):
                f=z[4*j+k]
                assert np.isclose(f['initial_accel_um_s2'],ar*z[k]['initial_accel_um_s2'])
                assert abs(f['initial_alpha_urad_s2']/z[k]['initial_alpha_urad_s2']-wr)<1e-12
    save(out,'size.csv',rows)
    return stage(30,'小型化と重心のずれ',cases)

def initial_net(kind):
    # Each illuminated surface receives its own phase coefficients.
    n=shape_count(kind)
    w=blank()
    for j in range(n):
        w[j]=[1.+.12*j,0.,.06*(j%3-1)]
    return w

def banks(out):
    rows=[];cases=[]
    for kind in range(2):
        for tag,name,w in [('off','受光のみ',blank()),('static','各面の光回路・記憶なし',initial_net(kind))]:
            r,c=shot(kind,tag,name,setup(12.,.62),np.array([2.,.7,0.])*1e-6,w)
            cases.append(c);rows.append(r)
    save(out,'banks.csv',rows)
    return stage(31,'面ごとの光回路',cases)

def draw(seed,band):
    rg=np.random.default_rng(seed)
    angle=rg.uniform(4.,20.) if band!='flip' else rg.uniform(135.,178.)
    spin=rg.uniform(-90,90,3)
    if band=='roll':spin[2]=rg.uniform(2000,4000)
    initial=setup(angle,rg.uniform(0,2*pi),spin)
    offset=rg.uniform(-1.,1.,3)*1.e-6*(20 if band=='bias' else 2)
    flux=SUN*rg.uniform(.85,1.15)
    kick=tuple(rg.uniform(-160,160,3))
    return initial,offset,flux,kick

def run_one(kind,w,case,h=STEP):
    initial,offset,flux,kick=case
    return attitude(kind,SIDE,MASS,initial,offset,flux,w,DURATION,h,int(600/h),kick)


def fitness(kind,w,samples):
    total=[]
    for case in samples:
        d,p,a,v,_,_=run_one(kind,w,case)
        total.append(a+.2*v+.045*np.mean(d[:,12])+.002*np.mean(d[:,13])+.01*p)
    return float(np.mean(total)+.2*max(total))


def evolve(kind,history):
    # Preserve the phase-only solution, then optimize a separate memory channel.
    rng=np.random.default_rng(32200+kind)
    samples=[draw(i,'normal') for i in range(32000,32012)]
    w=initial_net(kind)
    saved=[w.copy()]
    n=shape_count(kind)
    # No rear Z illumination in the training domain. Keep the back port frozen.
    active=np.arange(n if kind==0 else n-1)
    best=fitness(kind,w,samples)
    for mode in ('phase','memory'):
        for gen in range(8):
            candidates=[(best,w.copy())]
            for j in range(10):
                c=w.copy()
                scale=1.-.8*gen/7
                if mode=='phase':
                    c[active,0]=np.clip(w[active,0]*np.exp(rng.normal(0,.55*scale,len(active))),.2,7.)
                    c[active,2]=np.clip(w[active,2]+rng.normal(0,.05*scale,len(active)),-.25,.25)
                else:
                    centre=rng.uniform(4.,56.) if gen==0 else np.mean(w[active,1])+rng.normal(0.,8.*scale)
                    c[active,1]=np.clip(.5*(centre+w[active,1])+rng.normal(0.,6.*scale,len(active)),0.,65.)
                candidates.append((fitness(kind,c,samples),c))
            best,w=min(candidates,key=lambda t:t[0])
            history.append(dict(shape=SHAPES[kind],stage=mode,generation=gen+1,loss=best,
                                weights=json.dumps(w[:n].tolist(),separators=(',',':'))))
        saved.append(w.copy())
    assert np.array_equal(saved[1][:,[0,2]],saved[2][:,[0,2]])
    return saved


def train(out):
    from hashlib import sha256
    history=[];cases=[];learned={}
    for kind in range(2):
        models=evolve(kind,history)
        for tag,name,w in zip(('initial','phase','memory'),('初期回路','位相学習','位相固定＋履歴学習'),models):
            r,c=shot(kind,tag,name,setup(12.,.62),np.array([2.,.7,0.])*1e-6,w)
            cases.append(c)
            print('SW32',kind,tag,r['last20_deg'],r['last20_urad_s'],flush=True)
        learned[SHAPES[kind]]={k:v.tolist() for k,v in zip(('initial','phase','memory'),models)}
    save(out,'learning.csv',history)
    # Save immutable phase parents and explicitly separate the new parameter.
    phase={shape:values['phase'] for shape,values in learned.items()}
    opt=out/'phase.json'
    opt.write_bytes((json.dumps(phase,indent=2)+'\n').encode())
    ext=dict(source_sha256=sha256(opt.read_bytes()).hexdigest(),seconds=120,
             memory={name:[row[1] for row in d['memory']] for name,d in learned.items()},
             training=list(range(32000,32012)),test=list(range(33000,33032)))
    (out/'memory.json').write_bytes((json.dumps(ext,indent=2)+'\n').encode())
    return stage(32,'位相と光の履歴を学習',cases)


def load_net(out,kind,mode='memory'):
    from hashlib import sha256
    phase=(out/'phase.json').read_bytes()
    meta=json.loads((out/'memory.json').read_bytes())
    assert sha256(phase).hexdigest()==meta['source_sha256']
    assert not set(meta['training'])&set(meta['test'])
    w=np.array(json.loads(phase)[SHAPES[kind]])
    if mode=='memory':w[:,1]=meta['memory'][SHAPES[kind]]
    return w


def recovery(out):
    rows=[];reports=[];cases=[]
    for kind in range(2):
        for band,tag in [('normal','通常外乱'),('bias','各軸の偏心 ±20 µm'),('roll','高速自転'),('flip','裏面から入射')]:
            for model,label in [('off','受光のみ'),('phase','位相のみ'),('memory','履歴あり')]:
                w=blank() if model=='off' else load_net(out,kind,model)
                runs=[]
                for seed in range(33000,33032):
                    env=draw(seed,band)
                    a,b=[run_one(kind,w,env,h) for h in [STEP,STEP//2]]
                    ok=lambda r:int(r[2]<=1 and r[3]<=5)
                    rec=dict(shape=SHAPES[kind],band=band,model=model,seed=seed,
                         max_tilt_deg=a[1],tail_tilt_deg=a[2],tail_rate_urad_s=a[3],
                         settled_s=a[4] if a[4]<=DURATION else -1,pass_flag=ok(a),
                         fine_tilt_deg=b[2],fine_rate_urad_s=b[3],fine_pass=ok(b))
                    fine=run_one(kind,w,env,.25 if model=='memory' else 1.)
                    rec.update(verified_step_s=.25 if model=='memory' else 1.,
                        verified_deg=fine[2],verified_rate_urad_s=fine[3],verified_pass=ok(fine))
                    runs.append(rec);rows.append(rec)
                s=dict(shape=SHAPES[kind],band=band,model=model,n=len(runs),
                     coarse=sum(r['pass_flag'] for r in runs),fine=sum(r['fine_pass'] for r in runs),
                     passed=sum(r['verified_pass'] for r in runs),
                     changed=sum(r['verified_pass']!=r['pass_flag'] for r in runs),
                     median_deg=np.median([r['verified_deg'] for r in runs]))
                reports.append(s)
                print('SW33',kind,band,model,s['passed'],s['fine'],s['changed'],flush=True)
                if band=='normal' or model=='memory':
                    initial,offset,flux,kick=draw(33000,band)
                    result,c=shot(kind,band+'-'+model,tag+'・'+label,initial,offset,w,flux=flux,kick=kick,h=.25 if model=='memory' else 1.)
                    c['stats']['未学習の試験']=f"{s['passed']} / {len(runs)}"
                    assert result['passed']==runs[0]['verified_pass']
                    cases.append(c)
    save(out,'recovery.csv',rows)
    save(out,'recovery-counts.csv',reports)
    return stage(33,'外乱からの姿勢復元',cases)
