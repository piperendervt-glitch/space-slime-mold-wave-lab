"""Record one real training run, its wave inspection and two orbital launches.

Run next to film.py after building the offline Arena app. Uses the same Python
Playwright, Chrome and FFmpeg setup. No weights or trajectories are injected.
"""
import json
from pathlib import Path
import subprocess as sp
from tempfile import TemporaryDirectory

from film import FPS, HEIGHT, WIDTH, SCRATCH, Session, encoder, launch, sync_playwright

OUTPUT = Path(__file__).with_name('LUNA60-Orbits-iPhone.mp4')


def train(page, errors):
    """Pre-roll the untrained and failed trials with the actual controls."""
    demo = Session(page, errors, None)
    demo.press('[data-level="1"]')
    demo.press('#deck [data-n="10"]')
    demo.drag(demo.point('#deck [data-kind="2"]'), (146, 495), .45)
    demo.record(.15)
    demo.press('#time')
    demo.press('[data-speed="1200"]')
    demo.record(2.2)
    assert page.evaluate('arena.state().board.units.every(u=>!u.result.passed)')
    demo.press('#menu')
    demo.press('#learnAll')
    for _ in range(FPS*18):
        if page.evaluate('arena.state().board.round===3'):
            break
        demo.record(1/FPS)
    assert page.evaluate('arena.state().board.round===3')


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

    def select(key, value):
        p.locator(key).select_option(value=value, force=True)

    def fly():
        demo.press('#launch')
        for _ in range(FPS*3):
            demo.record(1/FPS)
            if p.locator('#odRate').count():
                break
        assert p.locator('#odSky').is_visible()
        select('#odRate', '4')

    demo.mark('Training G3')
    demo.record(2.8)
    assert p.evaluate('arena.state().board.units.every(u=>u.result.passed)')
    press('#menu', .85)
    press('#details', 1.45)
    press('#optical', 2.)
    demo.mark('Optical comparison')
    press('[data-wi="before"]', 1.45)
    press('[data-wi="now"]', .6)
    press('[data-wi="explode"]', .65)
    demo.drag(demo.point('.wiSpace', .37, .59), demo.point('.wiSpace', .67, .55), 1.8)
    demo.record(.8)
    press('#waveBack', .6)
    press('#history', 1.2)
    demo.mark('Learning trace')
    slider = '.scrollTrace'
    demo.drag(demo.point(slider, .97), demo.point(slider, .03), .85)
    demo.record(.5)
    demo.drag(demo.point(slider, .03), demo.point(slider, .97), 1.5)
    demo.record(.8)
    press('#logBack', .6)
    press('#toOrbit', 2.2)
    demo.mark('Earth')
    fly()
    demo.record(3.85)
    press('#odLocal', .8)
    select('#odSelect', '1')
    demo.record(1.85)
    assert '日照' in p.locator('#odLive').inner_text()
    assert '受信' in p.locator('#odSignal').inner_text()
    press('#odWhy', 2.45)
    demo.mark('Received position and decisions')
    panel = p.locator('#panel')
    depth = panel.evaluate('el=>el.querySelector(".scoreBars").getBoundingClientRect().top-el.getBoundingClientRect().top-el.clientHeight*.45')
    if depth>10:
        demo.record(1.65, lambda t: panel.evaluate('(el,v)=>el.scrollTop=v', t*depth))
        demo.record(1.85)
        demo.record(.65, lambda t: panel.evaluate('(el,v)=>el.scrollTop=v', (1-t)*depth))
    press('#radioDetail', 2.65)
    assert p.locator('#signals').evaluate('el=>el.open')
    top = panel.evaluate('el=>el.scrollTop')
    demo.record(.8, lambda t: panel.evaluate('(el,v)=>el.scrollTop=v', (1-t)*top))
    press('#x', .45)
    press('#odGlobe', 2.4)
    press('#odSetup', .65)
    press('[data-planet="sun"]', .65)
    select('#sign', '-1')
    demo.record(1.45)
    demo.mark('Sun')
    fly()
    demo.record(9.5)
    assert p.locator('#odSeek').evaluate('el=>el.value===el.max')
    press('#odReport', 2.55)
    demo.mark('Complete')


def check(target, total):
    sp.run(['ffmpeg','-xerror','-v','error','-i',str(target),'-f','null','-'], check=True)
    metadata = json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(target)]))
    video = metadata['streams'][0]
    assert video['codec_name']=='h264' and video['pix_fmt']=='yuv420p'
    assert (video['width'],video['height'])==(2*WIDTH,2*HEIGHT)
    assert int(video['nb_frames'])==total and abs(float(video['duration'])-total/FPS)<1e-4
    data = target.read_bytes()
    assert 0<data.index(b'moov')<data.index(b'mdat') and len(data)<9_000_000
    assert 45<=total/FPS<=60
    target.replace(OUTPUT)
    print(OUTPUT.name, total/FPS, 's', len(data), 'bytes', flush=True)


def render():
    SCRATCH.mkdir(exist_ok=True)
    with sync_playwright() as pw, TemporaryDirectory(dir=SCRATCH) as folder:
        target = Path(folder)/OUTPUT.name
        browser, page, errors = launch(pw)
        train(page, errors)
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
