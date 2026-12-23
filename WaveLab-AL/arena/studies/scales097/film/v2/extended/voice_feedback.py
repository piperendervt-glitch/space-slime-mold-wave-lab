"""Use the existing Kinako production client and its per-utterance cache.
Only the spoken lines and selected language/voice/model go to ElevenLabs.
Without --generate or --preview this reports the outstanding credit workload.
"""
import json,subprocess as sp,sys,argparse
from pathlib import Path
here=Path(__file__).resolve().parent
work=here.parents[6]/'verify-sun097'/'feedback-extended'
client=Path('C:/workspace/Raider-1220/film13')
def generate(lang,scenes,doit=False):
    setup=json.loads((client/'script.json').read_text(encoding='utf8'))
    config={k:setup[k] for k in ('narrator','model','name')}
    config['language']=lang
    config['lines']=[{'id':s['id'],'text':s.get(lang+'_read',s[lang])} for s in scenes]
    assert len(set(x['id'] for x in scenes))==len(scenes)
    src=(client/'kinako.mjs').read_text(encoding='utf8')
    assert 'language_code:s.language' in src and 'api.elevenlabs.io/v1/text-to-speech/' in src
    local=work/lang
    local.mkdir(parents=True,exist_ok=True)
    (local/'script.json').write_text(json.dumps(config,ensure_ascii=False,indent=2),encoding='utf8')
    (local/'kinako.mjs').write_text(src.replace(' / ja / defaults',' / '+lang+' / defaults'),encoding='utf8')
    proc=sp.run(['node','kinako.mjs','--audio-only' if doit else '--dry'],cwd=local,stdin=sp.DEVNULL)
    if proc.returncode:raise SystemExit(proc.returncode)
if __name__=='__main__':
    pa=argparse.ArgumentParser(description=__doc__)
    pa.add_argument('lang',choices=['en','ja','both'])
    pa.add_argument('--preview',action='store_true')
    pa.add_argument('--generate',action='store_true')
    args=pa.parse_args()
    s=json.loads((here/'story.json').read_text(encoding='utf8'))
    for lang in (['ja','en'] if args.lang=='both' else [args.lang]):
        generate(lang,s[:1] if args.preview else s,args.preview or args.generate)
