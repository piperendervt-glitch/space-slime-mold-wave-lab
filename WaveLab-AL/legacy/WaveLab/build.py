"""Build a standalone offline HTML, no packages or downloads."""
from pathlib import Path
import sys
root=Path(__file__).resolve().parent
def read(name):return (root/name).read_text(encoding='utf-8-sig')
out=Path(sys.argv[1]) if len(sys.argv)>1 else root/'LUNA60-WaveLab.html'
html=read('index.in').replace('/*STYLE*/',read('ui.css')+'\n'+read('recoil.css')+'\n'+read('external.css')+'\n'+read('bench.css'))
js='\n;\n'.join(read(p) for p in ['three.min.js','physics.js','mesh.js','scene.js','recoil.js','recoil-ui.js','sketch.js','external.js','bench-motion.js','bench-presets.js','bench-ui.js','beam-view.js','external-ui.js','app.js'])
out.write_text(html.replace('/*SCRIPTS*/','/*\n'+read('LICENSE-Three.txt')+'\n*/\n'+js),encoding='utf-8',newline='\n')
print(out, out.stat().st_size)
if len(sys.argv)==1:
    direct=root/'LUNA60-External.html'
    page=read(out.name).replace('<body>', '<body data-external>',1).replace('回折構造の逆設計</title>', '外部照射実験室</title>',1)
    direct.write_text(page,encoding='utf-8',newline='\n')
    print(direct, direct.stat().st_size)

