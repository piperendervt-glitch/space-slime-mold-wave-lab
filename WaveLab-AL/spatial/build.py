"""Build the small replay application for offline use."""
import json, csv
from pathlib import Path
ROOT=Path(__file__).resolve().parent
APP='LUNA60-Spatial.html'

def build(directory=ROOT):
    raw=(directory/'records.json').read_text(encoding='utf8')
    data=json.loads(raw)
    assert data['stages']
    html=(ROOT/'viewer.in').read_text(encoding='utf8')
    for key,name in (('PRIMITIVES','primitives.js'),('CONTROLS','controls.js')):
        assert html.count('__'+key+'__')==1
        html=html.replace('__'+key+'__',(ROOT/name).read_text(encoding='utf8'))
    assert html.count('__RECORDS__')==1
    (directory/APP).write_text(html.replace('__RECORDS__',raw.strip().replace('<',r'\u003c')),
                               encoding='utf8',newline='\n')
    print(APP, (directory/APP).stat().st_size,flush=True)

def collect(directory, stages):
    items=[]
    for s in stages:
        for c in s['cases']:
            items.append(dict(stage='SW'+str(s['id']),key=c['key'],name=s['name'],condition=c['label'],
                pass_flag=int(c['passed']),reason=c['reason'],end_t_s=c['frames'][-1]['t'],
                metric=c.get('metric',s['metric']),end_value=c['frames'][-1]['value'],unit=c.get('unit',s['unit'])))
    with (directory/'summary.csv').open('w',newline='',encoding='utf8') as f:
        w=csv.DictWriter(f,fieldnames=list(items[0]),lineterminator='\n')
        w.writeheader()
        w.writerows(items)
    (directory/'records.json').write_text(json.dumps(dict(stages=stages),separators=(',',':'),
        ensure_ascii=False,allow_nan=False)+'\n',encoding='utf8',newline='\n')
    build(directory)

if __name__=='__main__':build()
