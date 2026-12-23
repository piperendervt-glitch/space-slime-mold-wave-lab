"""Verify both masters, parse chapters and subtitle timing, decode A/V, and save a local review strip."""
import json,subprocess as sp,sys,re
from pathlib import Path
import numpy as np, cv2
here=Path(__file__).resolve().parent
work=here.parents[4]/'verify-sun097'/'body106-film'
def run(lang):
    name=here/('LUNA60-Body106-'+lang.upper()+'.mp4')
    cuts=json.loads((work/(lang+'.json')).read_text(encoding='utf8'))
    d=json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-show_format','-show_chapters','-of','json',str(name)]))
    v,=filter(lambda s:s['codec_type']=='video',d['streams'])
    a,=filter(lambda s:s['codec_type']=='audio',d['streams'])
    expected=sum(x['n'] for x in cuts)
    assert (v['width'],v['height'],v['codec_name'],v['pix_fmt'],v['avg_frame_rate'])==(1920,1080,'h264','yuv420p','30/1')
    assert (a['codec_name'],a['channels'],a['sample_rate'])==('aac',2,'48000')
    assert abs(float(a['duration'])-float(v['duration']))<.06
    assert int(v['nb_frames'])==expected
    assert len(d['chapters'])==13
    for ch,ref in zip(d['chapters'],cuts):
        assert ch['tags']['title']==ref['title']
        assert abs(float(ch['start_time'])-ref['start']/30)<.002
    assert not any(s['codec_type']=='subtitle' for s in d['streams'])
    with name.open('rb') as b:
        data=b.read(1048576)
        assert 0<data.find(b'moov')<data.find(b'mdat')
    subs=name.with_suffix('.srt').read_text(encoding='utf8').strip().split('\n\n')
    finish=0
    for i,c in enumerate(subs,1):
        n,stamp,*words=c.splitlines()
        assert i==int(n) and words
        start,stop=[sum(int(x)*k for x,k in zip(re.split('[:,]',q),[3600000,60000,1000,1])) for q in stamp.split(' --> ')]
        assert finish<=start<stop<1000*float(v['duration'])
        finish=stop
    cmd=['ffmpeg','-nostdin','-v','error','-xerror','-i',str(name)]
    sound=np.frombuffer(sp.check_output(cmd+['-map','0:a:0','-ac','1','-ar','16000','-f','f32le','-']),np.float32)
    assert .03<np.std(sound)<.27 and np.max(np.abs(sound))<1
    # Decode all video frames, sampling one every second. Check for blank frames after the fades.
    pics=np.frombuffer(sp.check_output(cmd+['-map','0:v:0','-vf','fps=1,scale=480:270','-pix_fmt','bgr24','-f','rawvideo','-']),np.uint8).reshape(-1,270,480,3)
    assert len(pics)==round(expected/30)
    assert min(np.std(p) for p in pics[1:-2])>6
    sheet=np.zeros((5*270,3*480,3),np.uint8)
    for j,cut in enumerate(cuts):
        frame=int((cut['start']+cut['n']*.875)/30)
        sheet[j//3*270:270+j//3*270,j%3*480:480+j%3*480]=pics[frame]
    cv2.imwrite(str(work/('master-'+lang+'.jpg')),sheet)
    report={'language':lang,'video':v['codec_name'],'audio':a['codec_name'],'frames':expected,'duration':float(v['duration']),'seconds_audio':float(a['duration']),
            'chapters':len(cuts),'caption_cues':len(subs),'bytes':name.stat().st_size,'rms_db':float(20*np.log10(sound.std()))}
    print(report,flush=True)
    (work/('verified-'+lang+'.json')).write_text(json.dumps(report,indent=2))
if __name__=='__main__':
    for code in sys.argv[1:] or ['ja','en']:run(code)
