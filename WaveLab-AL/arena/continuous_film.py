"""Capture a real launch, the fifth orbit's first exit and the optical inspector.

Run python continuous_film.py --check to exercise all controls without encoding,
or omit --check to write the silent iPhone MP4. See film.py for dependencies.
The UI advances one rendered frame at a time. No orbit or field data are injected.
"""
import json
from pathlib import Path
import subprocess as sp
import sys
from tempfile import TemporaryDirectory

from film import FPS, HEIGHT, WIDTH, SCRATCH, Session, encoder, launch, sync_playwright

OUTPUT = Path(__file__).resolve().with_name('LUNA60-Continuous-iPhone.mp4')


def scenes(demo):
    p = demo.page
    p.context.set_offline(True)
    # Position the existing tap indicator relative to the dialog if filtered.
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

    def press(selector, seconds):
        demo.press(selector)
        demo.record(seconds)

    def read(condition):
        return p.evaluate('()=>{const v=arena.voyage.state();return '+condition+'}')

    def until(condition, timeout=10):
        for _ in range(timeout*FPS):
            if read(condition):
                return
            demo.record(1/FPS)
        raise TimeoutError(condition)

    def speed(rate):
        p.locator('#odRate').select_option(value=str(rate), force=True)

    def info():
        return p.locator('.wiSpace').evaluate('el=>({...el.dataset})')

    def force_z():
        return float(info()['force'].split(',')[2])

    def slider(selector, a, b, duration):
        demo.drag(demo.point(selector, a), demo.point(selector, b), duration)

    demo.record(.65)
    demo.press('#earthRoute')
    demo.record(1.15)
    press('[data-laps="10"]', 1.15)
    press('#launch', .15)
    until('v.data?.lap===1')
    assert read('v.opts.laps===10 && v.passengers.length===3 && !v.opts.beam')
    demo.mark('Earth, 550 km, 3 units, sunlight')
    speed(32)
    until('v.data.lap===5 && v.pos>400')
    speed(4)
    until('document.querySelector("#odVerdict").textContent==="離脱"')
    assert read('v.data.lap===5 && Math.abs(v.data.cumulative[0].firstExit-27783.1581)<.01')
    demo.mark('First exit')
    press('#odPlay', 1.55)
    assert read('!v.playing')
    speed(128)
    press('#odPlay', .3)
    until('v.data.lap===10 && !v.playing && v.pos===720')
    demo.mark('End of lap 10')
    assert read('v.history===10 && Math.abs(v.data.cumulative[0].max-36200)<10')
    demo.record(1.25)
    press('#odLap', 2.35)
    assert p.locator('[data-review-lap]').count()==3
    press('#odKeep', .35)
    press('#odWhy', 1.55)
    press('#beamDetail', 1.65)
    assert info()['transparent']=='true' and force_z()>0
    demo.mark('Independent 60 GHz test')
    demo.drag(demo.point('.wiSpace',.65,.44), demo.point('.wiSpace',.41,.52), 1.35)
    press('[data-wi="transparent"]', 1.2)
    assert info()['transparent']=='false'
    press('[data-wi="transparent"]', .85)
    press('[data-wi="reset"]', .5)
    # Move the actual angle slider. Hold the grazing and reversed directions.
    slider('#wiAngle', .03, .267, 1.6)
    press('button[data-angle="90"]', .9)
    assert float(info()['hit'])==0
    slider('#wiAngle', .267, .5, 1.35)
    press('button[data-angle="180"]', 1.25)
    assert force_z()<0
    demo.mark('Reverse illumination')
    slider('#wiAngle', .5, .995, 2.65)
    assert float(info()['angle'])==360 and force_z()>0
    demo.record(.65)
    press('[data-wi="section"]', 1.2)
    assert info()['section']=='true'
    demo.mark('Section')
    slider('.wiSlice input', .53, .25, 1.)
    press('[data-wi="sweep"]', 2.25)
    press('[data-wi="sweep"]', .6)
    assert 10<float(info()['angle'])<80
    press('[data-wi="section"]', 1.95)
    assert info()['section']=='false' and info()['transparent']=='true'
    demo.mark('End')


def render():
    SCRATCH.mkdir(exist_ok=True)
    with sync_playwright() as pw, TemporaryDirectory(dir=SCRATCH) as folder:
        target = Path(folder)/OUTPUT.name
        browser, page, errors = launch(pw)
        pipe = None
        try:
            if '--check' not in sys.argv:
                pipe = encoder(target)
            demo = Session(page, errors, pipe.stdin if pipe else None)
            scenes(demo)
            assert not errors, errors
        finally:
            if pipe:
                pipe.stdin.close()
                rc = pipe.wait()
            browser.close()
        if pipe:
            assert rc == 0
            sp.run(['ffmpeg','-xerror','-v','error','-i',str(target),'-f','null','-'],check=True)
            metadata=json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(target)]))
            video,=metadata['streams']
            assert video['codec_name']=='h264' and video['pix_fmt']=='yuv420p'
            assert (video['width'],video['height'])==(2*WIDTH,2*HEIGHT)
            assert int(video['nb_frames'])==demo.total and abs(float(video['duration'])-demo.total/FPS)<1e-4
            data=target.read_bytes()
            assert 0<data.index(b'moov')<data.index(b'mdat')
            target.replace(OUTPUT)
            print(OUTPUT.name, demo.total/FPS, 's',len(data),'bytes',flush=True)


if __name__=='__main__':
    render()
