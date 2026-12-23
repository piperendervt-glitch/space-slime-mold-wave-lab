"""All durations in the edit are integer frames. Letters v and n select the voice source."""
from pathlib import Path
import json,sys,math
HOME=Path(__file__).resolve().parent
sys.path.insert(0,str(HOME.parent))
WORK=HOME.parents[5]/'verify-sun097'/'orbit-film-en'
TMP=WORK/'v2'
NAME='Space-Slime-Mold-Feedback-EN'
FPS=30
PACE=.88
def lines(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))
voices={'v':lines(WORK/'voice'/'timings.json'),'n':lines(TMP/'voice'/'timings.json')}
if len(voices['n'])<21 and (TMP/'voice'/'extras.json').is_file():voices['n']+=lines(TMP/'voice'/'extras.json')
# One intentional cut in the reflection scene. Finish the sentence on the orbital flyby.
order='n1 n2 v3 v4 n3 n4 v5 n5 n6 n7 v7 v8 pass n8 v9 v10 n9 n10 n11 n12 n13 n14 n21 n22 n15 n16 n20 n17 n18 n19'.split()
shots={}
total=0
for key in order:
    tag,num=('v',8) if key=='pass' else (key[0],int(key[1:]))
    va=(TMP if tag=='n' else WORK)/'voice'
    clip=voices[tag][num-1]
    sentences=clip['sentences']
    if key=='v8':sentences=sentences[:2]
    if key=='pass':sentences=sentences[2:]
    pad={'n1':(1.35,1.12),'n9':(1.1,1.4),'pass':(.42,1.98),'v8':(.63,1.08),'n13':(1.01,1.2),'n15':(.73,2.35),'n16':(.8,1.1),'n20':(.6,1.8),'n17':(.86,2.2),'n19':(1.12,3.15)}
    lead,rest=pad.get(key,(.68,1.02))
    offset=sentences[0]['start']
    count=math.ceil((lead+rest+(sentences[-1]['end']-offset)/PACE)*FPS)
    starts=[lead+(s['start']-offset)/PACE for s in sentences]
    shots[key]=dict(start=total,count=count,voice=va/clip['file'],sec=[p*FPS/count for p in starts],speech=list(zip(starts,sentences)))
    total+=count
if __name__=='__main__':
    for key,ent in shots.items():print('%6s %6.2f  %5.2f  '%(key,ent['start']/FPS,ent['count']/FPS),[round(x,3) for x in ent['sec']])
    print(total,'frames',total/FPS)
