"""Produce the English narration with the existing ElevenLabs production client.
Only the English sentences and the selected voice settings go to ElevenLabs.
Run with --preview for the first line. The client caches valid MP3s per line.
"""
import argparse
import json
from pathlib import Path
import subprocess as sp

here = Path(__file__).resolve().parent
work = here.parents[4] / 'verify-sun097' / 'body106-film' / 'eleven'
client = Path('C:/workspace/Raider-1220/film13')

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--preview',action='store_true')
    parser.add_argument('--dry',action='store_true')
    parser.add_argument('--generate',action='store_true')
    args=parser.parse_args()
    setup=json.loads((client/'script.json').read_text(encoding='utf8'))
    cues=json.loads((here/'narration.json').read_text(encoding='utf8'))
    assert len(cues)==26 and len(set(x['id'] for x in cues))==26
    if args.preview: cues=cues[:1]
    opts={k:setup[k] for k in ['narrator','name','model']}
    opts['language']='en'
    opts['lines']=[{'id':x['id'],'text':x['en']} for x in cues]
    work.mkdir(exist_ok=True,parents=True)
    # Keep the original client and its authentication flow. Only the log label changes.
    old=(client/'kinako.mjs').read_text(encoding='utf8')
    assert "language_code:s.language" in old
    local=old.replace(" / ja / defaults"," / en / defaults")
    (work/'kinako.mjs').write_text(local,encoding='utf8')
    (work/'script.json').write_text(json.dumps(opts,ensure_ascii=False,indent=2),encoding='utf8')
    dry=args.dry or not (args.preview or args.generate)
    res=sp.run(['node','kinako.mjs','--dry' if dry else '--audio-only'],cwd=work,stdin=sp.DEVNULL)
    if res.returncode:raise SystemExit(res.returncode)
    if dry:return
    index=json.loads((work/'voice'/'index.json').read_text(encoding='utf8'))
    for line in cues:
        key=line['id']
        mp3=work/index[key]
        wav=work/'voice'/(key+'.wav')
        sp.run(['ffmpeg','-nostdin','-v','error','-y','-i',str(mp3),'-ac','1','-ar','44100','-c:a','pcm_s24le',str(wav)],check=True)
    print('English clips ready',len(cues))

if __name__=='__main__':main()
