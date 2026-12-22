"""Offline replay of compact SW30–36 conditions for a portrait iPhone screen.

Build LUNA60-Compact.html first. Requires Python Playwright, Chrome/Chromium and
FFmpeg with libx264. Captures and encodes the existing UI without captions.
"""
import json
from math import cos, pi
from pathlib import Path
import subprocess as sp
from tempfile import TemporaryDirectory

from qa import APP, ROOT, browser, watch, ready, sync_playwright

OUTPUT = ROOT/'LUNA60-Compact-iPhone.mp4'
FPS = 16
WIDTH, HEIGHT = 390, 910
STYLE = """*{transition:none!important}aside{height:371px}
#graph{height:70px}section{padding-block:5px}#readout{gap:2px 2px}#frame{line-height:1.25;margin-top:4px}
"""
# Stable data key, expected pass, duration in seconds.
SCENES = [
    (30,'cross3-s1-2',False,3.5),
    (31,'cross3-off',False,4.),
    (31,'cube-off',False,4.),
    (32,'cube-memory',True,4.5),
    (33,'cross3-flip-memory',True,6.),
    (33,'cube-roll-memory',False,4.),
    (34,'cross30',False,4.),
    (34,'cross35',True,5.),
    (35,'orbit-cross3-drag',False,5.5),
    (35,'orbit-cross3-trim',True,5.5),
    (36,'school-0-2-36105',False,5.),
    (36,'school-0-2-36100',True,6.),
]


def ease(x):
    return .5-.5*cos(pi*min(1.,max(0.,x)))


def pose(stage,ok,t):
    """Return UI mode and camera angles. Keep paired trajectories comparable."""
    u=ease(t)
    if stage==30:return 'local',20+56*u,19+14*u,1.
    if stage==31:return 'local',32,24,1.
    if stage==32:return 'local',23+28*u,18+7*u,1.
    if stage==33:return 'local',32,24,1.
    if stage==34:return 'local',25+38*u,29+7*u,1.
    if stage==35 and t<.57:return 'sky',13+24*u,46+11*u,1.
    return 'local',22+48*u,25+8*u,1.


def shots(stage,ok,sec):
    total=int(sec*FPS)
    start,end=4,10
    count=total-start-end
    for i in range(count):
        t=i/(count-1)
        if stage==33 and ok:t=t**1.8
        copies=1+(start if i==0 else end if i==count-1 else 0)
        yield t,copies,pose(stage,ok,t)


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
    for n,key,ok,sec in SCENES:
        i,c=next((i,c) for i,c in enumerate(stages[n]) if c['key']==key)
        assert c['passed']==ok
        seq=list(shots(n,ok,sec))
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
        if(compact.state().mode!==(v!=='local'))document.querySelector('#mode').click()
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
                page.evaluate('([n,i])=>{compact.select(n,i);compact.play(false)}',[n,i])
                prev=None
                for t,copies,(mode,*cam) in seq:
                    if mode!=prev:
                        adjust(page,mode)
                        prev=mode
                    page.evaluate('([t,...cam])=>{compact.seek(t);compact.camera(...cam)}',[t,*cam])
                    frame=page.screenshot(type='jpeg',quality=93)
                    pipe.stdin.write(frame*copies)
                    total+=copies
                state=page.evaluate('compact.state()')
                assert (state['stage'],state['caseIndex'],state['fraction'])==(n,i,1)
                assert not state['playing'] and state['value']==c['frames'][-1]['value']
                assert not errors,errors
                print('SW'+str(n),c['label'],total/FPS,'s',flush=True)
        finally:
            pipe.stdin.close()
            rc=pipe.wait()
            b.close()
        assert rc==0 and total==FPS*sum(s[-1] for s in SCENES)
        sp.run(['ffmpeg','-xerror','-v','error','-i',str(target),'-f','null','-'],check=True)
        data=target.read_bytes()
        assert 0<data.index(b'moov')<data.index(b'mdat') and len(data)<7_000_000
        target.replace(OUTPUT)
        print(OUTPUT.name,total/FPS,'s',len(data),'bytes')


if __name__=='__main__':
    render()
