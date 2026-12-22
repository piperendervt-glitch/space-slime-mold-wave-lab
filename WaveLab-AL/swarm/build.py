"""Generate an offline 3D replay. No server required."""
import json
from pathlib import Path
import numpy as np
from links import MODES

ROOT=Path(__file__).resolve().parent

def validate(data):
    assert [s['id'] for s in data['stages']]==list(range(1,11))
    for stage in data['stages']:
        assert tuple(c['mode'] for c in stage['cases'])==MODES
        n={1:2,2:2,3:3}.get(stage['id'],12)
        for c in stage['cases']:
            assert isinstance(c['passed'],bool) and c['reason']
            f=c['frames']
            assert len(f)>1 and f[0]['t']==0 and all(a['t']<b['t'] for a,b in zip(f,f[1:]))
            for row in f:
                pos=np.asarray(row['p'])
                assert pos.shape==(n,3) and len(row['alive'])==len(row['signals'])==n
                assert 0<=min(row['signals'])<=max(row['signals'])<=1
                assert len(set(map(tuple,row['links'])))==len(row['links'])
                if c['mode']=='off':assert not row['links']
                for i,j in row['links']:
                    assert 0<=i<j<n and row['alive'][i] and row['alive'][j]
                if stage['id']==10:
                    assert np.shape(row['stars'])==(3,3) and len(row['center'])==3
    for key in ('grid','scale'):
        assert len(data[key])==9
        assert all(0<=r['connected']<=r['samples'] and 1<=r['median']<=r['n']-r['losses'] for r in data[key])

def build(src=ROOT):
    data=json.loads((src/'results.json').read_text(encoding='utf8'))
    validate(data)
    content=json.dumps(data,ensure_ascii=False,allow_nan=False,separators=(',',':')).replace('<',r'\u003c')
    shell=(ROOT/'viewer.in').read_text(encoding='utf8')
    assert shell.count('__RECORDS__')==1
    page=src/'LUNA60-Swarm.html'
    page.write_text(shell.replace('__RECORDS__',content),encoding='utf8',newline='\n')
    print(page.name,page.stat().st_size,'bytes')

if __name__=='__main__':build()
