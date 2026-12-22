"""Portrait replay of independent radial strings and measurement comparisons.

Build LUNA60-Arena.html first. Uses film.py, Playwright, Chrome and FFmpeg.
All readouts and 3D views come from the live offline UI.
"""
import json
from pathlib import Path
import subprocess as sp
from tempfile import TemporaryDirectory

from film import FPS, HEIGHT, WIDTH, SCRATCH, Session, encoder, launch, sync_playwright

OUTPUT = Path(__file__).with_name('LUNA60-Strings-iPhone.mp4')


def scenes(demo):
    p = demo.page
    # A filtered dialog becomes the containing block of the pointer ring.
    p.evaluate("""()=>{
        function align(e){
            const ring=document.querySelector('dialog:modal > i[style*="2147483647"]')
            if(!ring)return
            const r=ring.getBoundingClientRect()
            ring.style.left=(2*e.clientX-r.x-r.width/2)+'px'
            ring.style.top=(2*e.clientY-r.y-r.height/2)+'px'
        }
        for(const event of ['pointerdown','pointermove'])addEventListener(event,align,true)
    }""")

    def press(key, hold):
        demo.press(key)
        demo.record(hold)

    def select(key, value, hold):
        el = p.locator(key)
        if el.input_value()!=value:
            el.focus()
            demo.record(.2)
            el.select_option(value=value, force=True)
            assert p.locator(key).input_value()==value
        demo.record(hold)

    panel = p.locator('#panel')

    def scroll(target, seconds=.8):
        before, end = panel.evaluate('(el,t)=>[el.scrollTop,t*(el.scrollHeight-el.clientHeight)]', target)
        if abs(end-before)>3:
            demo.record(seconds, lambda t: panel.evaluate('(el,n)=>el.scrollTop=n', before+(end-before)*t))

    def rotate(x0, x1, seconds):
        view = '#stringField'
        demo.drag(demo.point(view, x0, .58), demo.point(view, x1, .4), seconds)

    def drift(radial, seconds):
        press('#strDrift', .6)
        select('#sRadial', radial, .8)
        assert p.locator('#strClock').is_visible()
        demo.mark('Drift '+p.locator('#sWorld').input_value())
        # Uniformly sample one reference orbit using the UI's own scrubber.
        frames = round(seconds*FPS)
        slider = p.locator('#strTime')
        for frame in range(1,frames+1):
            slider.evaluate("""(el,step)=>{
                el.value=step
                el.dispatchEvent(new Event('input',{bubbles:true}))
            }""", round(1000*frame/frames))
            demo.record(1/FPS)
        assert slider.input_value()=='1000'
        assert p.locator('#strSlip').inner_text().startswith('-')
        demo.mark('Final slip '+p.locator('#strSlip').inner_text())
        demo.record(1.45)
        press('#strDrift', .45)

    demo.mark('Radial strings')
    demo.record(1.55)
    press('#stringsStart', 1.75)
    rotate(.32, .68, 2.15)
    demo.record(.5)
    press('#strReset', .45)
    assert p.locator('#sLine').input_value()=='1'
    assert p.locator('#sStrands').input_value()=='16'
    drift('100', 4.8)
    select('#sRadial', '10', .4)
    select('#sWorld', 'earth', .05)
    select('#sSpacing', '1000', .05)
    select('#sCount', '11', .05)
    select('#sLength', '1000', .7)
    select('#sStrands', '1', 1.7)
    demo.mark('One string '+p.locator('#strErr').inner_text())
    press('#strFit', .4)
    select('#sStrands', '16', 1.45)
    select('#sStrands', '64', 1.95)
    demo.mark('64 x 11 '+p.locator('#strErr').inner_text())
    select('#sCount', '101', 1.7)
    select('#sLength', '10000', 1.25)
    demo.mark(p.locator('#strN').inner_text())
    assert '6,464' in p.locator('#strN').inner_text()
    rotate(.70, .37, 2.25)
    demo.record(.6)
    press('#strReset', .45)
    press('#strFit', .5)
    scroll(1)
    demo.record(1.9)
    scroll(0)
    select('#sWorld', 'sun', 2.2)
    demo.mark('Sun '+p.locator('#strN').inner_text())
    scroll(1)
    demo.record(1.75)
    scroll(0)
    drift('1000000', 5.2)
    select('#sWorld', 'earth', 1.1)
    demo.mark('Single chain')
    press('[data-sense=chain]', 1.6)
    scroll(1)
    press('#star', 1.55)
    press('#star', 1.7)
    scroll(0)
    press('[data-sense=frame]', 1.6)
    press('[data-sense=pin]', 1.45)
    select('#s_angle', '90', 1.4)
    select('#s_angle', '45', 1.35)
    demo.mark('Wave routing')
    press('[data-sense=relay]', 1.85)
    press('[data-port="1"]', 1.8)
    press('[data-sense=trace]', 1.8)
    wait = '[data-var=waitS]'
    demo.drag(demo.point(wait, .12), demo.point(wait, .96), 2.4)
    demo.record(1.65)
    assert '識別できず' in p.locator('.trResult').inner_text()
    demo.mark('Done')


def check(target, total):
    sp.run(['ffmpeg','-xerror','-v','error','-i',str(target),'-f','null','-'], check=True)
    metadata = json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(target)]))
    video = metadata['streams'][0]
    assert video['codec_name']=='h264' and video['pix_fmt']=='yuv420p'
    assert (video['width'],video['height'])==(2*WIDTH,2*HEIGHT)
    assert int(video['nb_frames'])==total and abs(float(video['duration'])-total/FPS)<1e-4
    data = target.read_bytes()
    assert 0<data.index(b'moov')<data.index(b'mdat') and len(data)<9_000_000
    assert 60<=total/FPS<=80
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


if __name__=='__main__':
    render()
