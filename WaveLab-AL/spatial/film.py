"""Offline replay of spatial SW22–28 conditions for a portrait iPhone screen.

Build LUNA60-Spatial.html first. Requires Python Playwright, Chrome/Chromium and
FFmpeg with libx264. Captures and encodes the existing UI without captions.
"""
import json
from math import cos, pi
import os
from pathlib import Path
import subprocess as sp
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
APP = ROOT/'LUNA60-Spatial.html'
OUTPUT = ROOT/'LUNA60-Spatial-iPhone.mp4'
FPS = 16
WIDTH, HEIGHT = 390, 898
STYLE = """*{transition:none!important}aside{height:365px}
#graph{height:70px}section{padding-block:5px}#readout{gap:4px 2px}#frame{line-height:1.45}
"""
# Stable data key, expected pass, duration in seconds.
SCENES = [
    (22,'cube-held',True,4.5),
    (22,'cube-free',False,5.),
    (23,'stack-through',False,3.5),
    (23,'stack-relay',True,3.5),
    (24,'evolved-both-82400',False,4.),
    (24,'local-both-82400',True,4.5),
    (25,'normal-free',False,4.),
    (25,'normal-rate',True,4.),
    (26,'handover-100y',False,4.),
    (26,'normal-rate-100y',True,4.),
    (27,'stars-P-3-passive-78006',True,4.5),
    (28,'stars-P-5-active-78009',False,5.),
    (28,'stars-S-4-active-78006',True,9.5)
]


def ease(x):
    return .5-.5*cos(pi*min(1.,max(0.,x)))


def pose(stage,ok,t):
    """Return UI mode and camera angles. Keep paired trajectories comparable."""
    u=ease(t)
    if stage==22:return 'local',-8+101*ease((t-.12)/.88),42*ease((t-.14)/.56),1.
    if stage==23:return 'local',-17+34*u,18+17*u,1.03
    if stage==24:return 'local',17+69*u,18+15*u,1.
    if stage==25:return 'sky',12+42*u,43+16*u,1.
    if stage==26:return 'local',-6+18*u,57+18*u,1.07
    if stage==27:return 'sky',17+31*u,41+18*u,1.
    if t<.30:return 'sky',14+21*ease(t/.30),48,1.
    if t<.65:return 'primary',22+29*ease((t-.30)/.35),52,1.
    return 'local',14+57*ease((t-.65)/.35),23+18*ease((t-.65)/.35),1.


def shots(stage,ok,sec):
    total=int(sec*FPS)
    start,end=4,10
    pause=9 if stage==23 else 0
    count=total-start-end-pause
    for i in range(count):
        t=i/(count-1)
        if pause and i==count//2:t=.5
        copies=1+(start if i==0 else end if i==count-1 else pause if i==count//2 else 0)
        yield t,copies,pose(stage,ok,t)


def encoder(path):
    return sp.Popen(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','image2pipe',
        '-framerate',str(FPS),'-vcodec','mjpeg','-i','-','-an',
        '-vf','scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p',
        '-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
        '-c:v','libx264','-preset','medium','-crf','19','-maxrate','935k','-bufsize','1350k',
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
    chrome=Path(os.environ.get('CHROME_BIN','C:/Program Files/Google/Chrome/Application/chrome.exe'))
    b=pw.chromium.launch(executable_path=str(chrome) if chrome.is_file() else None, headless=True)
    page=b.new_page(viewport={'width':WIDTH,'height':HEIGHT},device_scale_factor=2)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    page.on('request',lambda r:errors.append(r.url) if r.url.startswith(('http:','https:')) else None)
    page.goto(APP.as_uri())
    page.wait_for_function('!!window.spatial',timeout=5000)
    page.evaluate('document.fonts.ready.then(()=>spatial.play(false))')
    page.add_style_tag(content=STYLE)
    return b,page,errors


def adjust(page,mode):
    page.evaluate("""v=>{
        if(spatial.state().mode!==(v!=='local'))document.querySelector('#mode').click()
        const f=document.querySelector('#follow')
        if(v!=='local' && (f.getAttribute('aria-pressed')==='true')!==(v==='primary'))f.click()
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
                page.evaluate('([n,i])=>{spatial.select(n,i);spatial.play(false)}',[n,i])
                prev=None
                for t,copies,(mode,*cam) in seq:
                    if mode!=prev:
                        adjust(page,mode)
                        prev=mode
                    page.evaluate('([t,...cam])=>{spatial.seek(t);spatial.camera(...cam)}',[t,*cam])
                    frame=page.screenshot(type='jpeg',quality=93)
                    pipe.stdin.write(frame*copies)
                    total+=copies
                state=page.evaluate('spatial.state()')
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
        assert 0<data.index(b'moov')<data.index(b'mdat') and len(data)<7_800_000
        target.replace(OUTPUT)
        print(OUTPUT.name,total/FPS,'s',len(data),'bytes')


if __name__=='__main__':
    render()
