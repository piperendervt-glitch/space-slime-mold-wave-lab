from pathlib import Path
ROOT=Path(__file__).resolve().parent
APP=ROOT/'LUNA60-Assembly.html'
legacy=ROOT.parent/'legacy'/'WaveLab'
def build():
    html=(ROOT/'scene.in').read_text(encoding='utf8')
    license=(legacy/'LICENSE-Three.txt').read_text(encoding='utf8')
    scripts=[(legacy/'three.min.js').read_text(encoding='utf8')]
    scripts += [(ROOT/f).read_text(encoding='utf8') for f in ('optical.js','dynamics.js','scale.js','workbench.js')]
    js='/*\n'+license+'\n*/\n'+'\n;\n'.join(scripts)
    assert '</script>' not in js and html.count('__ENGINE__')==1
    APP.write_text(html.replace('__ENGINE__',js),encoding='utf8',newline='\n')
    print(APP.name,APP.stat().st_size)
if __name__=='__main__': build()
