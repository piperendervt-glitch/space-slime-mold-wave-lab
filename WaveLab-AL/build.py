from design import *
import base64
def load(k):return json.loads((R/(k+'.json')).read_text())
def csvread(k):return list(csv.DictReader(open(R/(k+'.csv'),encoding='utf8')))
def series(k,columns,s=1):
 return np.round(np.array([[float(r[x]) for x in columns.split()] for r in csvread(k)[::s]]),7).tolist()
data={k:load(k) for k in ['finalist','plates','tracking','attitude','orbit','evolution','swarm']}
data['thermal']={k:series('E4-'+k,'time_s T_K Fx_nN Fz_nN charge_J P_W A minus_port plus_port delta_rad',10) for k in ['fixed','instant','memory']}
data['em']={}
for name in ['flat','ramp','trained','mirror','early']:
 refine=name in ['trained','mirror']
 key=name if name!='early' else 'trained'
 row=next(d for d in csvread('E1-validation' if refine else 'E1-Maxwell') if d['body']==key and float(d['dx_mm'])==.2)
 p=np.load(R/(('refined-' if refine else '')+key+'-field.npz'))
 u=p['Ey'];field=np.stack([u.real,u.imag],-1)
 data['em'][name]=dict(**{k:float(row[k]) for k in 'Fx Fy Fz Tx Ty Tz abs_W mass_g_proxy comX comZ box_nN'.split()},slice=base64.b64encode(np.clip(np.round(127.5+field/np.max(np.abs(u))*127),0,255).astype('u1').tobytes()).decode(),w=u.shape[1],h=u.shape[0])
data['ledger']=[{k:float(d[k]) if k!='mode' else d[k] for k in d} for d in csvread('E6-ledger')]
data['holdout']=[d for d in csvread('AL6-holdout') if d['period']=='900']
data['angle']=series('E2-angle','angle_deg captured_W Fx Fy Fz Ty',3)
data['offset']=series('E2-xy','mm intercept_W Fx Fy Fz Ty')
data['tracks']=csvread('E2-tracks')[8:]
data['acoustic']=csvread('acoustic')
data['energy']={k:series('energy-'+k,'s Pin A R T S work_W charge_J T_K converted_W rad_W net_J',1 if k=="mirror" else 12) for k in ['mirror','optical','thermal','history']}
data['local']={key:[[float(r[x]) for x in 't_s x_m y_m alt_m sun_W beacon_W'.split()] for r in csvread('AL7-local') if r['steps']=='3600' and r['body']==key] for key in ['Earth','Moon','Bennu']}
data['sectors']=[[float(row[name]) for name in 'offset_x offset_y Fx Fy Fz Tx Ty Tz abs_W box_nN'.split()] for row in csvread('E2-Maxwell') if float(row['dx_mm'])==.2]
data['source']={key:[[float(r[x]) for x in 't_s Fx Fy Fz Tx Ty Tz'.split()] for r in csvread('AL1-source') if r['mode']==key] for key in ['fixed','spot','source','blink','pair','opposed','shadow','reflected_path']}
def compact(a):
 if isinstance(a,list):return list(map(compact,a))
 if isinstance(a,dict):return {k:compact(v) for k,v in a.items()}
 return float('%.7g'%a) if isinstance(a,float) else a
src=Path('legacy/WaveLab')
def read(name):return (src/name).read_text(encoding='utf8')
def local(name):return Path(name).read_text(encoding='utf8')
html=read('index.in').replace('/*STYLE*/',read('ui.css')+'\n'+read('recoil.css')+'\n'+read('external.css')+'\n'+read('bench.css')+'\n'+local('lab.css')).replace('<header>','<header><button id="toAL">実験へ</button>').replace('<script>/*SCRIPTS*/',local('lab.in')+'<script>/*SCRIPTS*/')
js='/*\n'+read('LICENSE-Three.txt')+'\n*/\n'+'\n;\n'.join(read(p) for p in ['three.min.js','physics.js','mesh.js','scene.js','recoil.js','recoil-ui.js','sketch.js','external.js','bench-motion.js','bench-presets.js','bench-ui.js','beam-view.js','external-ui.js','app.js'])
js=js.replace('root.WavePhysics=WavePhysics;', 'root.WavePhysics=WavePhysics;root.modalFFT=fft;')
js=js.replace('sync();refresh();view(\'home\');requestAnimationFrame(loop);',"""window.editor={get:()=>current().dump(),put:model=>{const prev=snapshot();restore({model});undo.push(prev);redo=[];limitHistory()},resume:()=>{sync();refresh();window.dispatchEvent(new Event('resize'))}};sync();refresh();view('home');requestAnimationFrame(loop);""")
js=js.replace('scene?.render(phase,dt);',"if(document.body.classList.contains('design'))scene?.render(phase,dt);").replace("if($('dialog').open||","if(!document.body.classList.contains('design')||$('dialog').open||")
js+='\n;const REC='+json.dumps(compact(data),separators=(',',':'),allow_nan=False)+';\n'+local('custom.js')+'\n;'+local('lab.js')
out=Path('LUNA60-WaveLab-AL.html')
out.write_text(html.replace('/*SCRIPTS*/',js).replace('回折構造の逆設計</title>','外部照射と人工生命</title>'),encoding='utf8')
print(out,out.stat().st_size)
