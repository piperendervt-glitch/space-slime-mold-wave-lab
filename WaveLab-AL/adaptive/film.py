"""Offline replay of adaptive SW37–44 conditions for a portrait iPhone screen.

Build LUNA60-Adaptive.html first. Requires Python Playwright, Chrome/Chromium and
FFmpeg with libx264. Captures and encodes the existing UI without captions.
"""
import json
from math import cos, pi
from pathlib import Path
import subprocess as sp
from tempfile import TemporaryDirectory

from qa import APP, ROOT, browser, watch, ready, sync_playwright

OUTPUT = ROOT/'LUNA60-Adaptive-iPhone.mp4'
FPS = 16
WIDTH, HEIGHT = 390, 924
STYLE = """*{transition:none!important}aside{height:389px}
#speed,#reset,#play{display:none}
footer:before{content:'記録再生';color:#75f5d8;font-size:11px;font-weight:700}
footer{padding:11px;}
#graph{height:72px}

section{padding-block:5px}#readout{gap:2px 2px}#frame{line-height:1.25;margin-top:4px}
"""
# Order, exact replay key and duration. Each sequence runs from t=0 to its end.
SCENES = [
    (37,'sw37-0-0-37000',3.5),
    (37,'sw37-0-2-37000',5.5),
    (38,'sw38-0-0-38000',3.5),
    (38,'sw38-0-2-38000',5.5),
    (39,'sw39-0-2-39000',5.),
    (40,'large-1000-nominal',5.),
    (41,'sw41-0-2',6.),
    (42,'sw42-0-2',5.),
    (43,'sw43-0-0-1',4.),
    (43,'sw43-0-1-1',4.),
    (44,'sun-drag43',4.5),
    (44,'sun-trim43',4.5),
]


def ease(x):
    return .5-.5*cos(pi*min(1.,max(0.,x)))


def pose(stage,t):
    """Gentle camera motion. Keep the same pose across paired controls."""
    u=ease(t)
    if stage==37:return 'local',28+13*u,34+5*u,1.
    if stage==38:return 'local',-4+8*u,73-12*u,1.
    if stage==39:return 'local',21+23*u,26+10*u,1.
    if stage==40:return 'local',15+60*u,25+10*u,1.
    if stage==41:return 'local',23+22*u,35-9*u,1.
    if stage==42:return 'local',22+21*u,35+8*u,1.
    if stage==43:return 'local',15+15*u,29+8*u,1.
    if stage==44:return 'sky',13+24*u,46+11*u,1.
    raise ValueError(stage)


def shots(stage,sec):
    total=int(sec*FPS)
    start,end=3,8
    count=total-start-end
    for i in range(count):
        t=i/(count-1)
        copies=1+(start if i==0 else end if i==count-1 else 0)
        yield t,copies,pose(stage,t)


def encoder(path):
    return sp.Popen(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','image2pipe',
        '-framerate',str(FPS),'-vcodec','mjpeg','-i','-','-an',
        '-vf','scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p',
        '-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
        '-c:v','libx264','-preset','medium','-crf','19','-maxrate','860k','-bufsize','1350k',
        '-profile:v','high','-level','4.1','-movflags','+faststart','-tag:v','avc1',str(path)],stdin=sp.PIPE)


def source():
    raw=json.loads((ROOT/'records.json').read_text(encoding='utf8'))
    stages={s['id']:s['cases'] for s in raw['stages']}
    for n,key,sec in SCENES:
        i,c=next((i,c) for i,c in enumerate(stages[n]) if c['key']==key)
        seq=list(shots(n,sec))
        assert sum(z[1] for z in seq)==sec*FPS and seq[0][0]==0 and seq[-1][0]==1
        yield n,i,c,seq


def launch(pw):
    b=browser(pw)
    page=b.new_page(viewport={'width':WIDTH,'height':HEIGHT},device_scale_factor=2)
    errors=watch(page)
    page.goto(APP.as_uri())
    ready(page)
    page.add_style_tag(content=STYLE)
    return b,page,errors


def adjust(page,mode):
    page.evaluate("""v=>{
        if(adaptive.state().mode!==(v!=='local'))document.querySelector('#mode').click()
    }""",mode)
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
    assert page.evaluate("document.querySelector('#frame').getBoundingClientRect().bottom<=document.querySelector('footer').getBoundingClientRect().top")


def render():
    total=0
    with sync_playwright() as pw, TemporaryDirectory(dir=ROOT) as folder:
        target=Path(folder)/OUTPUT.name
        b,page,errors=launch(pw)
        pipe=encoder(target)
        try:
            for n,i,c,seq in source():
                page.evaluate('([n,i])=>{adaptive.select(n,i);adaptive.play(false)}',[n,i])
                prev=None
                for t,copies,(mode,*cam) in seq:
                    if mode!=prev:
                        adjust(page,mode)
                        prev=mode
                    page.evaluate('([t,...cam])=>{adaptive.seek(t);adaptive.camera(...cam)}',[t,*cam])
                    frame=page.screenshot(type='jpeg',quality=93)
                    pipe.stdin.write(frame*copies)
                    total+=copies
                state=page.evaluate('adaptive.state()')
                assert (state['stage'],state['caseIndex'],state['fraction'])==(n,i,1)
                assert not state['playing'] and abs(state['value']-c['frames'][-1]['value'])<1.e-8
                assert not errors,errors
                print('SW'+str(n),c['label'],total/FPS,'s',flush=True)
        finally:
            pipe.stdin.close()
            rc=pipe.wait()
            b.close()
        assert rc==0 and total==FPS*sum(s[-1] for s in SCENES)
        sp.run(['ffmpeg','-xerror','-v','error','-i',str(target),'-f','null','-'],check=True)
        metadata=json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(target)]))
        video=metadata['streams'][0]
        assert video['codec_name']=='h264' and video['pix_fmt']=='yuv420p'
        assert (video['width'],video['height'])==(2*WIDTH,2*HEIGHT)
        assert int(video['nb_frames'])==total and abs(float(video['duration'])-total/FPS)<1e-4
        data=target.read_bytes()
        assert 0<data.index(b'moov')<data.index(b'mdat') and len(data)<7_000_000
        target.replace(OUTPUT)
        print(OUTPUT.name,total/FPS,'s',len(data),'bytes')


if __name__=='__main__':
    render()
