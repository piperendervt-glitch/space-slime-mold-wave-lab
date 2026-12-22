"""Build one offline document from frozen simulation output."""
from pathlib import Path
ROOT=Path(__file__).resolve().parent
APP='LUNA60-Volume.html'

def build(out=ROOT):
    src=(ROOT/'viewer.in').read_text(encoding='utf8')
    assert src.count('__RECORDS__')==1
    data=(out/'results.json').read_text(encoding='utf8').strip().replace('<',r'\u003c')
    (out/APP).write_text(src.replace('__RECORDS__',data),encoding='utf8',newline='\n')
    print(APP,(out/APP).stat().st_size,'bytes')

if __name__=='__main__':build()
