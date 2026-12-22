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
# Keep solar and swarm studies offline. Unpack only the selected experiment.
import zlib
# Preserve the original AL data exactly. Only AL startup waits on decompression.
i=html.index(';const REC=')+len(';const REC=')
_,length=json.JSONDecoder().raw_decode(html[i:])
record=html[i:i+length]
payload=base64.b64encode(zlib.compress(record.encode('utf8'),9)).decode()
sub(';const REC='+record,""";const alRecords=(async()=>{
 const bytes=Uint8Array.from(atob('"""+payload+"""'),c=>c.charCodeAt(0));
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
 return new Response(stream).json()
})()""")
sub(";(()=>{\n'use strict';\nconst $=s=>document.getElementById(s),V=", """;(async()=>{
'use strict';
const REC=await alRecords;
const $=s=>document.getElementById(s),V=""")
sub("requestAnimationFrame(loop)\n})();\n\n</script></body>", """requestAnimationFrame(loop)
})().catch(e=>{
 const b=document.getElementById('goLab');
 if(b){b.disabled=true;b.title='記録の展開に失敗しました。LUNA60-WaveLab-AL.html を直接開いてください'}
 console.error(e)
});

</script></body>""")
# The base program already carries Three. Embed it once; reconstitute matching
# copies on demand, preserving each offline study's exact code and license.
three = read('../WaveLab-AL/legacy/WaveLab/three.min.js').rstrip()
trimmed = '\n'.join(line.rstrip(' \t') for line in three.split('\n'))
start = html.index(three)
tag = html.rindex('<script>', 0, start)
assert html.find('</script>',tag)>start+len(three)
html = html[:tag]+'<script id="studioRuntime">'+html[tag+8:]
sub(three,'/*LUNA_SHARED_START*/'+three+'/*LUNA_SHARED_END*/')
for folder,study in [('sunlab','Solar'),('nursery','Nursery'),('swarm','Swarm'),
                     ('formation','Formation'),('volume','Volume'),('spatial','Spatial'),('assembly','Assembly'),
                     ('compact','Compact'),('adaptive','Adaptive'),('clay','Clay'),('arena','Arena')]:
    document=home.parent/'WaveLab-AL'/folder/('LUNA60-'+study+'.html')
    raw=document.read_text(encoding='utf8')
    assert '/*LUNA_CORE_' not in raw
    content=raw.replace(three,'/*LUNA_CORE_RAW*/').replace(trimmed,'/*LUNA_CORE_TRIM*/')
    assert content.replace('/*LUNA_CORE_RAW*/',three).replace('/*LUNA_CORE_TRIM*/',trimmed)==raw
    payload=zlib.compress(content.encode('utf8'),9)
    packed=base64.b64encode(payload).decode('ascii')
    code='const '+study.upper()+'_STUDY="'+packed+'";\n'+code
assert '</script>' not in code
sub('</body>',read('flight.in')+read('studio.in')+'<script>'+code+'\n})();</script></body>')
out=home/'LUNA60-Studio.html'
out.write_text(html,encoding='utf8')
print(out.name,out.stat().st_size)
