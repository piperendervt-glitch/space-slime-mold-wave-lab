"""Assemble the standalone game from checked-in sources, with no network dependencies."""
from pathlib import Path
ROOT=Path(__file__).resolve().parent
STUDIO=ROOT.parents[1]/'WaveLab-Studio'
APP=ROOT/'LUNA60-Clay.html'

def read(path):
    return path.read_text(encoding='utf-8-sig')

def build():
    text=read(ROOT/'editor.in')
    parts={k:read(ROOT/(k+'.js')) for k in ('swarm','plate','brush','view','controls')}
    parts['render']=parts.pop('view')
    parts.update(css=read(ROOT/'style.css'),physics=read(STUDIO/'physics.js'),
                 three='/*\n'+read(STUDIO/'LICENSE-Three.txt')+'\n*/\n'+read(ROOT.parent/'legacy/WaveLab/three.min.js'))
    for name,body in parts.items():
        tag='__'+name.upper()+'__'
        assert text.count(tag)==1 and '</script' not in body
        # Keep GLSL line breaks when embedding the vendored Three.js module.
        text=text.replace(tag,'\n'.join(line.rstrip(' \t') for line in body.split('\n')))
    APP.write_bytes(text.encode('utf8'))
    print(APP.name,APP.stat().st_size)
if __name__=='__main__':build()
