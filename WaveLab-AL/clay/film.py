"""Capture pointer edits and their actual measured results in the offline clay editor.

Requires Python Playwright, Chrome or Chromium and FFmpeg with libx264.
The only extra visual is a pointer ring following the actual mouse events.
"""
import json
from math import cos, pi, sin
import os
from pathlib import Path
import subprocess as sp
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
APP = ROOT/'LUNA60-Clay.html'
OUTPUT = ROOT/'LUNA60-Clay-iPhone.mp4'
SCRATCH = ROOT.parents[1]/'verify-spatial'
FPS = 20
WIDTH, HEIGHT = 390, 900


def ease(x):
    return .5-.5*cos(pi*min(1.,max(0.,x)))


def launch(pw):
    chrome = Path(os.environ.get('CHROME_BIN','C:/Program Files/Google/Chrome/Application/chrome.exe'))
    b = pw.chromium.launch(executable_path=str(chrome) if chrome.is_file() else None,
                          headless=True, args=['--enable-unsafe-swiftshader',
                            '--disable-background-timer-throttling'])
    p = b.new_page(viewport={'width':WIDTH,'height':HEIGHT},
                   device_scale_factor=2,is_mobile=True,has_touch=True)
    p.set_default_timeout(18000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    p.on('request',lambda r:errors.append(r.url) if r.url.startswith(('http:','https:')) else None)
    p.goto(APP.as_uri())
    p.evaluate('document.fonts.ready')
    p.add_style_tag(content='*{transition:none!important}')
    p.evaluate("""()=>{
        const tap=document.createElement('i')
        tap.id='filmPointer'
        document.body.append(tap)
        tap.setAttribute('style','pointer-events:none;position:fixed;top:0;left:0;z-index:2147483647;display:none;width:22px;height:22px;transform:translate(-50%,-50%);border-radius:50%;border:1px solid white;background:#dcfffe25;box-shadow:0 0 0 1px #07203666,0 0 12px #06162866')
        function mark(e){
            tap.style.display=e.buttons?'block':'none'
            tap.style.left=e.clientX+'px';tap.style.top=e.clientY+'px'
        }
        for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])
            addEventListener(type,mark,true)
    }""")
    return b,p,errors


def encoder(path):
    return sp.Popen(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','image2pipe',
        '-framerate',str(FPS),'-vcodec','mjpeg','-i','-','-an',
        '-vf','scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p',
        '-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
        '-c:v','libx264','-preset','medium','-crf','18','-maxrate','1380k','-bufsize','2070k',
        '-profile:v','high','-level','4.1','-movflags','+faststart','-tag:v','avc1',str(path)],stdin=sp.PIPE)


def check(target,total):
    sp.run(['ffmpeg','-xerror','-v','error','-i',str(target),'-f','null','-'],check=True)
    metadata=json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(target)]))
    video=metadata['streams'][0]
    assert video['codec_name']=='h264' and video['pix_fmt']=='yuv420p'
    assert (video['width'],video['height'])==(2*WIDTH,2*HEIGHT)
    assert int(video['nb_frames'])==total and abs(float(video['duration'])-total/FPS)<1e-4
    data=target.read_bytes()
    assert 0<data.index(b'moov')<data.index(b'mdat') and len(data)<9_000_000
    assert 30<=total/FPS<=45
    target.replace(OUTPUT)
    print(OUTPUT.name,total/FPS,'s',len(data),'bytes',flush=True)


class Session:
    def __init__(self,p,errors,stream):
        self.page=p
        self.errors=errors
        self.stream=stream
        self.total=0

    def snap(self,copies=1):
        assert not self.errors,self.errors
        frame=self.page.screenshot(type='jpeg',quality=94)
        self.stream.write(frame*copies)
        self.total+=copies

    def hold(self,seconds):
        self.snap(round(seconds*FPS))

    def box(self,selector):
        el=self.page.locator(selector)
        el.wait_for(state='visible')
        b=el.bounding_box()
        assert b['width']>1 and b['height']>1,b
        return (b['x'],b['y'],b['width'],b['height'])

    def press(self,selector):
        x,y,w,h=self.box(selector)
        assert 0<x+w*.5<WIDTH and 0<y+h*.5<HEIGHT,(selector,x,y,w,h)
        mouse=self.page.mouse
        mouse.move(x+w*.5,y+h*.5)
        mouse.down()
        self.hold(.15)
        mouse.up()

    def stroke(self,path,seconds,button='left'):
        mouse=self.page.mouse
        mouse.move(*path(0))
        mouse.down(button=button)
        self.snap()
        n=round(seconds*FPS)-1
        for j in range(1,n+1):
            x,y=path(ease(j/n))
            assert 0<x<WIDTH and 0<y<HEIGHT,(x,y)
            mouse.move(x,y)
            self.snap()
        mouse.up(button=button)

    def mark(self,name):
        assert self.page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        print(f"{self.total/FPS:.2f}s",name,flush=True)


def render():
    SCRATCH.mkdir(exist_ok=True)
    with sync_playwright() as pw, TemporaryDirectory(dir=SCRATCH) as folder:
        target=Path(folder)/OUTPUT.name
        b,p,errors=launch(pw)
        pipe=encoder(target)
        demo=Session(p,errors,pipe.stdin)
        try:
            scenes(demo)
            assert not errors,errors
        finally:
            pipe.stdin.close()
            rc=pipe.wait()
            b.close()
        assert rc==0
        check(target,demo.total)


def scenes(demo):
    p=demo.page
    p.wait_for_function('!!window.clay')
    def report(label,hold=1.55,expected=None):
        p.wait_for_function('!!clay.state().result&&!clay.state().busy')
        demo.mark(label+' '+p.locator('#verdict').inner_text())
        if expected is not None:
            assert p.evaluate('clay.state().result.passed')==expected,label
        demo.hold(hold)

    def sweep(seconds):
        n=round(seconds*FPS)
        for i in range(n):
            j=round(i*72/(n-1))
            p.evaluate("""v=>{
                const el=document.querySelector('#seek')
                el.value=v
                el.dispatchEvent(new Event('input',{bubbles:true}))
            }""",j)
            demo.snap()
        assert p.evaluate('clay.state().frame')==72

    def drag(a,b,seconds,button='left',bend=0):
        def path(t):
            return a['x']+t*(b['x']-a['x']),a['y']+t*(b['y']-a['y'])+bend*sin(t*pi)
        demo.stroke(path,seconds,button=button)

    def pull(i,du,dv,seconds):
        pts=p.evaluate("""([i,dr,dt])=>{
          const base=clay.state().data.p[i], a=.43,b=.5
          const delta=[Math.cos(a)*dr-Math.sin(a)*Math.sin(b)*dt,
                       Math.sin(a)*dr+Math.cos(a)*Math.sin(b)*dt,
                       Math.cos(b)*dt]
          return [clay.project(base),clay.project(base.map((x,k)=>x+delta[k]))]
        }""",[i,du,dv])
        drag(*pts,seconds)

    def angled():
        x,y,w,h=demo.box('#scene')
        drag(dict(x=x+.30*w,y=y+.72*h),dict(x=x+.73*w,y=y+.64*h),2.35,'right',12.)

    def select(i):
        demo.press('#levels')
        demo.hold(1.05)
        demo.press(f'[data-level="{i}"]')

    report('01 lost member',1.75,False)
    demo.press('#pin')
    demo.hold(1.0)
    pull(7,-14,0,2.60)
    report('pull',1.55,True)
    demo.press('#undo')
    report('undo',1.20,False)
    demo.press('#redo')
    report('redo',1.15,True)
    demo.press('#verify')
    report('verify',1.6,True)
    assert p.evaluate('clay.state().result.h')==30
    sweep(3.6)
    demo.hold(.65)
    select(5)
    report('06 cloud',1.45,False)
    pull(26,-14,-4,2.35)
    report('join',1.4,True)
    demo.press('#fit')
    demo.hold(.5)
    angled()
    demo.hold(.65)
    select(2)
    report('03 light',1.7,False)
    pts=p.evaluate('[[.9375,-2.5,0],[.9375,2.5,0]].map(clay.project)')
    drag(*pts,2.05)
    report('raise',1.5,True)
    demo.press('#iso')
    demo.hold(.8)
    angled()
    demo.hold(.55)
    demo.press('#seeds [data-seed="lens"]')
    report('free',1.)
    demo.press('#mirror')
    demo.hold(.45)
    x,y,w,h=demo.box('#scene')
    drag(dict(x=x+.4*w,y=y+.54*h),dict(x=x+.61*w,y=y+.48*h),1.8,'left',-35.)
    report('mirror',1.)
    demo.press('#seeds [data-seed="blaze"]')
    report('blaze',2.,True)
    demo.mark('done')


if __name__=='__main__':
    render()
