import json,base64,re
from pathlib import Path
home=Path(__file__).resolve().parent
def read(s):return (home/s).read_text(encoding='utf-8-sig')
html=read('base.html')
def sub(k,v):
 global html
 assert html.count(k)==1,k
 html=html.replace(k,v)
sub('<body>','<body class="inFlight">')
sub('<button id="toWave">','<button id="toFlight">宇宙飛行</button><button id="toWave">')
sub('LUNA 60 ─ Wave Lab ・ 外部照射と人工生命','LUNA 60 ─ 設計工房と軌道試験')
sub('</head>','<style>'+''.join(read(x+'.css') for x in ['flight','presets','orbit','worldsUI','field','vectors','studio','motion'])+'</style></head>')
sub("if(!document.body.classList.contains('design')&&!$('alDlg').open)","if(!document.body.classList.contains('inFlight')&&!document.body.classList.contains('design')&&!$('alDlg').open)")
assets={p.stem:'data:image/'+('jpeg' if p.suffix=='.jpg' else 'png')+';base64,'+base64.b64encode(p.read_bytes()).decode() for p in sorted((home/'assets').glob('*.*'))}
bench=json.loads(read('checks/benchmark.json'))
from field import pack
worker=read('physics.js')+'\nonmessage=e=>{const {c,h,locks}=e.data,train=FlightPhysics.trainer(c,h,locks);for(let i=0;i<c.iterations;i++)postMessage(train())}'
code='\n;(()=>{\n"use strict";\n'+read('physics.js')+'\nconst STUDIO_EXAMPLES='+read('checks/studio-trials.json')+',MEDIA='+json.dumps(assets)+',TRAINCODE='+json.dumps(worker,ensure_ascii=False)+',PRETRAIN='+json.dumps({k:bench[k] for k in ['best','history']})+',BENCH='+json.dumps(bench)+',FIELD='+json.dumps(pack(home))+';\n'
for f in ['render','map','timeline','flight','panels','presets','waves','worldsUI','field','vectors','studio-core','benchview','studio','motion-core','motion-forecast','wave-flow-core','wave-flow','motion']:code+=read(f+'.js')+'\n'
# Keep the solar experiment accessible when the Studio HTML is copied alone.
sun=(home.parent/'WaveLab-AL/sunlab/LUNA60-Solar.html').read_text(encoding='utf8')
code='const SOLAR_STUDY='+json.dumps(sun,ensure_ascii=False).replace('<',r'\u003c')+';\n'+code
nursery=(home.parent/'WaveLab-AL/nursery/LUNA60-Nursery.html').read_text(encoding='utf8')
code='const NURSERY='+json.dumps(nursery,ensure_ascii=False).replace('<',r'\u003c')+';\n'+code
swarm=(home.parent/'WaveLab-AL/swarm/LUNA60-Swarm.html').read_text(encoding='utf8')
code='const SWARM_STUDY='+json.dumps(swarm,ensure_ascii=False).replace('<',r'\u003c')+';\n'+code
# A self-contained compressed copy keeps the flight screen quick to parse.
import zlib
formation=(home.parent/'WaveLab-AL/formation/LUNA60-Formation.html').read_text(encoding='utf8')
packed=base64.b64encode(zlib.compress(formation.encode('utf8'),9)).decode('ascii')
code='const FORMATION_STUDY="'+packed+'";\n'+code
assert '</script>' not in code
sub('</body>',read('flight.in')+read('studio.in')+'<script>'+code+'\n})();</script></body>')
out=home/'LUNA60-Studio.html'
out.write_text(html,encoding='utf8')
print(out.name,out.stat().st_size)
