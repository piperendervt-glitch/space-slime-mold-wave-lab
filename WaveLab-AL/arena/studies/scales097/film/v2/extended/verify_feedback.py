"""After muxing, decode the entire master, sample scene luma, check chapters,
selected captions, audio timing and a clean cover frame from the title shot."""
import csv,json,sys,subprocess as sp,re,hashlib,os
from pathlib import Path
import numpy as np
from PIL import Image
here=Path(__file__).resolve().parent
work=here.parents[6]/'verify-sun097'/'feedback-extended'
def ff(*args):
    return sp.run(['ffmpeg','-nostdin','-v','error','-xerror','-y',*map(str,args)],check=True,stdout=sp.PIPE).stdout
def stamp(text):
    h,m,s,ms=map(int,re.split('[:,]',text))
    return h*3600+m*60+s+ms/1000
def verify(lang):
    base=here/('Space-Slime-Mold-Feedback-Extended-'+lang.upper())
    fn=base.with_suffix('.mp4')
    srt=base.with_suffix('.srt').read_text(encoding='utf-8-sig')
    sc=json.loads((work/(lang+'.json')).read_text(encoding='utf8'))
    n=sum(s['n'] for s in sc)
    probe=json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-show_format','-show_chapters','-of','json',str(fn)],encoding='utf8'))
    v,a=probe['streams'][:2]
    assert v['codec_name']=='h264' and v['pix_fmt']=='yuv420p' and v['width']==1920 and v['height']==1080 and int(v['nb_frames'])==n and v['avg_frame_rate']=='30/1'
    assert a['codec_name']=='aac' and a['channels']==2 and a['sample_rate']=='48000'
    assert not any(z['codec_type']=='subtitle' for z in probe['streams'])
    assert a['tags']['language']==dict(ja='jpn',en='eng')[lang]
    assert abs(float(a['duration'])-n/30)<.06
    ch=[z for z in sc if 'chapter' in z]
    assert len(ch)==len(probe['chapters'])==17
    for row,s in zip(probe['chapters'],ch):
        assert abs(float(row['start_time'])-s['start']/30)<.002
        assert row['tags']['title']==s['chapter'][lang=='en']
    subs=[];end=0
    for i,b in enumerate(re.split('\n\n+',srt.strip())):
        seq,times,*lines=b.splitlines();assert int(seq)==i+1 and 1<=len(lines)<=2 and all(lines)
        t0,t1=[stamp(x) for x in times.split(' --> ')]
        assert end<=t0<t1<=n/30+.001
        subs.append((t0,t1,' '.join(lines)));end=t1
    assert all(any(a['start']/30<t1 and t0<(a['start']+a['n'])/30 for t0,t1,_ in subs) for a in sc)
    # Both the edit and the publishable captions use the display text.
    # Kana pronunciation hints are only part of the speech synthesis input.
    squash=lambda s:re.sub(r'\s+','',s)
    assert squash(''.join(s for _,_,s in subs))==squash(''.join(q[lang] for q in sc))
    for cue in sc:
        s=cue['start']/30
        t=(cue['start']+cue['n'])/30
        captions=[c for c in subs if s<=c[0]<t]
        assert captions and captions[-1][1]<=t+.002
        assert squash(''.join(c[2] for c in captions))==squash(cue[lang])
    draft=(here/('YouTube-'+lang.upper()+'.md')).read_text(encoding='utf-8-sig')
    markers=re.findall(r'^(\d+):(\d{2}) (.+)$',draft,flags=re.M)
    assert len(markers)==len(ch)
    for cue,(m,s,name) in zip(ch,markers):
        assert int(m)*60+int(s)==cue['start']//30
        assert name==cue['chapter'][lang=='en']
    with fn.open('rb') as f:
        header=f.read(1024*1024)
    assert b'moov' in header
    # Decode every video frame and audio packet, retain a tiny diagnostic one frame per second.
    raw=ff('-threads',4,'-i',fn,'-map','0:v','-vf','fps=1,scale=96:54:flags=area,format=gray','-f','rawvideo','pipe:1','-map','0:a','-f','null','-')
    frames=np.frombuffer(raw,dtype=np.uint8).reshape(-1,54,96).astype(float)
    assert abs(len(frames)-n/30)<1
    level=frames.reshape(len(frames),-1).max(axis=1)
    assert np.min(level[2:-2])>70
    # Verify that the final compressed soundtrack was copied bit for bit.
    def soundtrack(path):return hashlib.sha256(ff('-i',path,'-map','0:a:0','-c:a','copy','-f','adts','-')).hexdigest()
    aud=soundtrack(fn)
    assert aud==soundtrack(work/(lang+'.m4a'))
    poster=here/(base.stem+'-Cover.jpg')
    ff('-ss',str(sc[0]['n']*.58/30),'-i',fn,'-frames:v',1,'-q:v','2','-update',1,poster)
    assert Image.open(poster).size==(1920,1080)
    r={'file':fn.name,'size':fn.stat().st_size,'frames':n,'duration':n/30,'chapters':len(ch),'srt_cues':len(subs),
       'audio_sha256':aud,'audio_levels':json.loads((work/(lang+'-mix.json')).read_text())['encoded'],
       'fps':v['avg_frame_rate'],'dimensions':[v['width'],v['height']],'cover':poster.name,
       'luma_samples':len(frames),'minimum_peak_luma_inside':float(np.min(level[2:-2]))}
    print(r,flush=True)
    with fn.open('rb') as f:
        dig=hashlib.sha256()
        for b in iter(lambda:f.read(1024*1024),b''):dig.update(b)
    r['file_sha256']=dig.hexdigest()
    (work/(lang+'-verified.json')).write_text(json.dumps(r,indent=2))
if __name__=='__main__':
    for lang in sys.argv[1:] or ['ja','en']:verify(lang)
