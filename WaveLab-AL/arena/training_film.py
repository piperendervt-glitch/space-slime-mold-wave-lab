"""Record the hands-on guide and three held-out tests in the offline tether room.

Requires film.py, Python Playwright, Chrome and FFmpeg. All trials run inside Arena. The timeline plays back the actual numerical solutions.
"""
import json
from pathlib import Path
import subprocess as sp
from tempfile import TemporaryDirectory

from film import FPS, HEIGHT, WIDTH, SCRATCH, Session, encoder, launch, sync_playwright

OUTPUT = Path(__file__).with_name('LUNA60-Training-iPhone.mp4')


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

    def scroll(selector, endpoint, seconds=.85):
        el=p.locator(selector)
        start,maximum=el.evaluate('e=>[e.scrollTop,e.scrollHeight-e.clientHeight]')
        end=round(maximum*endpoint)
        if abs(start-end)>10:
            demo.record(seconds,lambda t:el.evaluate('(e,n)=>e.scrollTop=n',round(start+(end-start)*t)))
            demo.record(.4)

    def until(js, limit=10):
        for _ in range(FPS*limit):
            demo.record(1/FPS)
            if p.evaluate(js):
                return
        raise TimeoutError(js)

    def stage(world):
        target='#lt'+world.title()
        press('[data-stage="'+world+'"]',1.25)
        demo.mark('Launch '+world)
        demo.press(target)
        until('!!document.querySelector("#lfScrub")')
        p.click('#lfShort')
        scrub=p.locator('#lfScrub')
        press('#lfPlay',.3)
        current=int(scrub.input_value())
        span=int(scrub.get_attribute('max'))
        assert current<span
        frames=6*FPS
        for i in range(frames):
            scrub.evaluate("""(el,n)=>{
                el.value=n
                el.dispatchEvent(new Event('input',{bubbles:true}))
            }""",current+round((span-current)*i/(frames-1)))
            demo.record(1/FPS)
        assert int(scrub.input_value())==span
        demo.mark(p.locator('#lfCount').inner_text().replace('\n',' '))
        assert int(p.locator('#lfOrbit').get_attribute('data-failed')) in (1,2)
        demo.record(1.75)
        for _ in range(2):
            press('#lfNext',1.7)
            demo.mark(p.locator('#lfStatus').inner_text()+' '+p.locator('#lfReason').inner_text())
        press('#lfBack',1)
        scroll('.ltGrid',0)
        demo.record(1.05)

    demo.mark('Training room')
    demo.record(1.15)
    press('#loomStart',1.15)
    press('#lmGuide',1.8)
    press('[data-lg-tab="2"]',1.7)
    press('[data-lg-tab="3"]',2.1)
    press('[data-lg="close"]',.65)
    press('[data-shape="line"]',.75)
    press('[data-align="radial"]',1.)
    demo.press('#lmPlay')
    until("document.querySelector('#lmScrub').getBoundingClientRect().width>0")
    p.locator('#lmSpeed').select_option('4',force=True)
    demo.record(3.9)
    assert p.locator('#lmScrub').input_value()=='1000'
    press('#lmStop',.55)
    press('#lmQueueAdd',1.1)
    for name in ('ring','cube'):
        press(f'[data-shape="{name}"]',1.05)
        press('#lmQueueAdd',1.)
    demo.mark('Three designs')
    press('#lmTrials',1.5)
    assert p.locator('#ltCards article').count()==3
    scroll('#ltCards',1,.55)
    scroll('.ltGrid',1)
    p.locator('#ltTrials').select_option('60',force=True)
    p.locator('#ltMethod').select_option('shape',force=True)
    demo.record(1.45)
    demo.mark('Pose and geometry, 60 trials')
    demo.press('#ltTrain')
    until('!document.querySelector(".ltProgress") && document.querySelectorAll(".ltReport b").length===3')
    scroll('.ltGrid',0)
    demo.mark(p.locator('#ltCards').inner_text().replace('\n',' '))
    demo.record(1.65)
    press('[data-detail="1"]',2.05)
    scroll('#ltCards',0,.65)
    demo.record(.9)
    scroll('.ltGrid',1)
    stage('earth')
    scroll('.ltGrid',1)
    stage('sun')
    scroll('#ltCards',1,.65)
    demo.record(1.)
    press('#ltGuide',1.4)
    press('[data-lg-tab="5"]',2.6)
    assert p.locator('.lgDone').count()==6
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
    assert 45<=total/FPS<=85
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
