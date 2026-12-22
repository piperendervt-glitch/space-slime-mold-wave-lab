"""Record the offline Arena UI in a portrait Chrome viewport.

Requires Python Playwright >=1.45, Chrome or Chromium, ffmpeg and ffprobe.
The browser's clock advances one frame at a time, independent of rendering
speed. The only extra visual is the ring following the pointer.
"""
from datetime import datetime, timedelta, timezone
import json
from math import cos, pi, sin
import os
from pathlib import Path
import subprocess as sp
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
APP = ROOT/'LUNA60-Arena.html'
OUTPUT = ROOT/'LUNA60-Arena-iPhone.mp4'
SCRATCH = ROOT.parents[1]/'verify-spatial'
FPS = 20
WIDTH, HEIGHT = 390, 880


def launch(pw):
    chrome = Path(os.environ.get('CHROME_BIN', 'C:/Program Files/Google/Chrome/Application/chrome.exe'))
    browser = pw.chromium.launch(executable_path=str(chrome) if chrome.is_file() else None,
                                 headless=True, args=['--enable-unsafe-swiftshader',
                                                      '--disable-background-timer-throttling'])
    page = browser.new_page(viewport={'width':WIDTH, 'height':HEIGHT},
                            device_scale_factor=2, is_mobile=True, has_touch=True)
    page.set_default_timeout(8000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type=='error' else None)
    page.on('request', lambda r: errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    page.clock.install(time=start)
    page.clock.pause_at(start+timedelta(seconds=2))
    page.goto(APP.as_uri())
    page.evaluate('document.fonts.ready')
    page.add_style_tag(content='*{transition:none!important}')
    page.evaluate("""()=>{
        const tap = document.createElement('i')
        tap.style.cssText = 'pointer-events:none;position:fixed;z-index:2147483647;width:22px;height:22px;transform:translate(-50%,-50%);border-radius:50%;border:1px solid white;background:#dcfffe25;box-shadow:0 0 0 1px #07203666,0 0 12px #06162866'
        function mark(e){
            if(!e.buttons || e.type==='pointercancel'){tap.remove(); return}
            if(!tap.isConnected) (document.querySelector('dialog:modal')||document.body).append(tap)
            tap.style.left=e.clientX+'px'
            tap.style.top=e.clientY+'px'
        }
        for(const ev of ['pointerdown','pointermove','pointerup','pointercancel'])
            addEventListener(ev, mark, true)
    }""")
    page.clock.fast_forward(100)
    return browser, page, errors


class Session:
    def __init__(self, page, errors, stream):
        self.page = page
        self.errors = errors
        self.stream = stream
        self.total = 0

    def record(self, seconds, motion=None):
        frames = round(seconds*FPS)
        for i in range(frames):
            if motion:
                motion(.5-.5*cos(pi*(i+1)/frames))
            self.page.clock.fast_forward(1000//FPS)
            assert not self.errors, self.errors
            if self.stream is not None:
                self.stream.write(self.page.screenshot(type='jpeg', quality=94))
            self.total += 1

    def point(self, selector, u=.5, v=.5):
        box = self.page.locator(selector).bounding_box()
        assert box and min(box['width'], box['height'])>1, selector
        x, y = box['x']+u*box['width'], box['y']+v*box['height']
        assert 0<x<WIDTH and 0<y<HEIGHT, (selector, x, y)
        return x, y

    def press(self, selector):
        mouse = self.page.mouse
        mouse.move(*self.point(selector))
        mouse.down()
        self.record(.15)
        mouse.up()

    def drag(self, start, end, seconds, bend=0):
        mouse = self.page.mouse
        x, y = start
        dx, dy = end[0]-x, end[1]-y
        mouse.move(x, y)
        mouse.down()
        self.record(.10)
        self.record(seconds, lambda t: mouse.move(x+t*dx+bend*sin(t*pi), y+t*dy))
        mouse.up()

    def mark(self, name):
        assert self.page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        print(f"{self.total/FPS:.2f}s", name, flush=True)


def encoder(target):
    return sp.Popen(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','image2pipe',
        '-framerate',str(FPS),'-vcodec','mjpeg','-i','-','-an',
        '-vf','scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p',
        '-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
        '-c:v','libx264','-preset','medium','-crf','18','-maxrate','1480k','-bufsize','2220k',
        '-profile:v','high','-level','4.1','-movflags','+faststart','-tag:v','avc1',str(target)], stdin=sp.PIPE)


def check(target, total):
    sp.run(['ffmpeg','-xerror','-v','error','-i',str(target),'-f','null','-'], check=True)
    metadata = json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(target)]))
    video = metadata['streams'][0]
    assert video['codec_name']=='h264' and video['pix_fmt']=='yuv420p'
    assert (video['width'],video['height'])==(2*WIDTH,2*HEIGHT)
    assert int(video['nb_frames'])==total and abs(float(video['duration'])-total/FPS)<1e-4
    data = target.read_bytes()
    assert 0<data.index(b'moov')<data.index(b'mdat') and len(data)<9_000_000
    assert 35<=total/FPS<=43
    target.replace(OUTPUT)
    print(OUTPUT.name, total/FPS, 's', len(data), 'bytes', flush=True)


def render():
    SCRATCH.mkdir(exist_ok=True)
    with sync_playwright() as pw, TemporaryDirectory(dir=SCRATCH) as folder:
        target = Path(folder)/OUTPUT.name
        browser, page, errors = launch(pw)
        pipe = encoder(target)
        demo = Session(page, errors, pipe.stdin)
        try:
            scenes(demo)
            assert not errors, errors
        finally:
            pipe.stdin.close()
            rc = pipe.wait()
            browser.close()
        assert rc==0
        check(target, demo.total)


def scenes(demo):
    p = demo.page
    def menu(button):
        demo.press('#menu')
        demo.record(.8)
        demo.press(button)

    def report(expected_round, passed):
        result = p.evaluate("""()=>{
            const {units,round,t,m,exchanges,play}=arena.state().board
            return {round, t, end:m.duration, exchanges, play, n:units.length,
                    passes:units.filter(u=>u.result.passed).length,
                    errors:units.map(u=>u.result.error.toFixed(3))}
        }""")
        demo.mark(str(result))
        assert result['n']==10 and result['t']==result['end'] and not result['play']
        assert result['round']==expected_round and result['passes']==passed
        if expected_round:
            assert result['exchanges']>0

    demo.mark('Environment and library')
    demo.record(2.5)
    demo.press('[data-level="1"]')
    demo.record(1.6)
    demo.press('#deck [data-n="10"]')
    demo.record(.8)
    demo.drag(demo.point('#deck [data-kind="2"]'), (146, 495), 1.95, bend=18)
    demo.record(5.7)
    report(0, 0)

    demo.press('#time')
    demo.record(1.3)
    demo.press('[data-speed="1200"]')
    demo.record(.4)
    menu('#learnAll')
    demo.mark('Learning')
    # The generation search happens in a real worker. Advance until all
    # individuals have actually crossed the gate or the trial has timed out.
    for _ in range(9*FPS):
        if not p.evaluate('arena.state().board.play'):
            break
        demo.record(1/FPS)
    report(3, 10)
    demo.record(.8)
    demo.drag((252, 560), (167, 577), 1.8)
    demo.record(.65)

    menu('#results')
    demo.mark('Trial log')
    demo.record(2.25)
    demo.press('#inside [data-unit="2"]')
    demo.record(2.65)
    demo.press('#x')
    demo.record(.4)
    menu('#saveSkill')
    demo.mark('Save and freeze layer 1')
    demo.record(1.65)
    demo.press('[data-lock="1"]')
    demo.record(.8)
    demo.press('#keep')
    demo.record(2.3)
    assert p.evaluate("""()=>{
        const {tree,board}=arena.state(),u=board.units.find(a=>a.id===2)
        return tree.length===1 && tree[0].locks===1 && u.locks===1 &&
               tree[0].h.every((v,i)=>v===u.h[i])
    }""")
    demo.press('#x')
    demo.record(1.15)
    demo.mark('Done')


if __name__=='__main__':
    render()
