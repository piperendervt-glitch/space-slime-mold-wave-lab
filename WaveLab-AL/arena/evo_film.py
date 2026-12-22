"""Record Evolution Lab in the built offline Arena (portrait, 20 fps).

Run python evo_film.py --check for a rehearsal, then python evo_film.py.
See film.py for dependencies. Only game controls and the browser clock drive
the demonstration. The script never substitutes a trajectory or a score.
"""
import json
from pathlib import Path
import subprocess as sp
import sys
from tempfile import TemporaryDirectory

from field_film import Tour
from film import FPS, WIDTH, HEIGHT, SCRATCH, encoder, launch, sync_playwright

OUTPUT = Path(__file__).resolve().with_name('LUNA60-Evolution-iPhone.mp4')


def navigate(demo):
    p = demo.page
    value = p.input_value

    def active(key):
        return p.get_attribute(key,'aria-pressed') == 'true'

    def at_end(key):
        return value(key) == p.get_attribute(key,'max')

    def check():
        assert p.locator('#panel').evaluate('el=>el.scrollWidth<=el.clientWidth+2')
        assert all(s not in p.inner_text('#panel') for s in ('NaN','Infinity','undefined'))

    def choose(key,option):
        if value(key) != option:
            demo.choose(key,option,.7)
        check()

    def view(shape):
        key = '#evCanvas' if shape else '#evGlobe'
        if not p.locator(key).is_visible():
            demo.tap('#evShape' if shape else '#evOrbit',.75)
        demo.ready(key)
        return key

    def turn(key,sign):
        start = demo.point(key,.5+.13*sign,.47)
        finish = demo.point(key,.5-.13*sign,.59)
        demo.drag(start,finish,1.4)

    def evolve():
        demo.mark('Generations / '+value('#evLine'))
        view(True)
        demo.tap('#evEvolve',.3)
        assert active('#evEvolve') and int(value('#evGen'))<=2
        generations = set()
        for _ in range(12*FPS):
            generations.add(int(value('#evGen')))
            if not active('#evEvolve'):
                break
            demo.record(1/FPS)
        assert at_end('#evGen') and len(generations)>=int(value('#evGen'))-1, generations
        check()
        demo.mark(f'Generation {value("#evGen")}')
        demo.record(1.2)

    def flight(stage,rate='2',drag=0):
        demo.mark('Flight / '+value('#evLine')+' / '+stage)
        choose('#evStage',stage)
        key = view(stage!='orbit')
        choose('#evRate',rate)
        assert not active('#evPlay')
        demo.record(.6)
        demo.tap('#evPlay',.45)
        assert active('#evPlay') and int(value('#evSeek'))>0
        if drag:
            turn(key,drag)
        for _ in range(14*FPS):
            if not active('#evPlay'):
                break
            demo.record(1/FPS)
        check()
        assert not active('#evPlay') and at_end('#evSeek')
        demo.mark('Complete / '+value('#evSeek')+' / '+p.inner_text('#evName')+' / '+p.inner_text('#evOutcome'))
        demo.record(1.6)

    demo.mark('Launch')
    demo.record(1.15)
    demo.tap('#evoStart',.8)
    demo.ready('#evLine')
    choose('#evLine','sun')
    evolve()
    turn(view(True),1)
    flight('1','4')
    flight('5','2',-1)
    assert value('#evSign')=='-1'
    flight('orbit','2',1)
    choose('#evSign','1')
    flight('orbit','4')
    choose('#evLine','sunBody')
    evolve()
    choose('#evSign','-1')
    flight('orbit','2')
    choose('#evLine','earth')
    choose('#evSign','1')
    flight('5','2')
    flight('orbit','2',-1)
    demo.mark('Start a fresh 5-generation search')
    demo.tap('#evNew',1.65)
    assert value('#evCount')=='5' and value('#evPopulation')=='14'
    demo.tap('#evRun',.5)
    # Give the actual worker time to complete; the main page uses a virtual clock.
    for _ in range(30*FPS):
        if not p.locator('#evRun').is_disabled():
            break
        demo.record(1/FPS)
    assert value('#evLine')=='local' and value('#evGen')=='5'
    assert '70 / 70' in p.inner_text('#evProgress')
    demo.mark(p.inner_text('#evProgress'))
    demo.record(1.75)
    demo.tap('#evNew',1.75)
    check()
    demo.mark('End')


def verify(target,frames):
    sp.run(['ffmpeg','-xerror','-v','error','-i',str(target),'-f','null','-'],check=True)
    metadata = json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(target)]))
    video, = metadata['streams']
    assert video['codec_name']=='h264' and video['pix_fmt']=='yuv420p'
    assert (video['width'],video['height'])==(2*WIDTH,2*HEIGHT)
    assert int(video['nb_frames'])==frames and abs(float(video['duration'])-frames/FPS)<1e-4
    data=target.read_bytes()
    assert 0<data.index(b'moov')<data.index(b'mdat')
    target.replace(OUTPUT)
    print(OUTPUT.name,frames/FPS,'s',frames,'frames',len(data),'bytes',flush=True)


def render():
    SCRATCH.mkdir(exist_ok=True)
    with sync_playwright() as pw, TemporaryDirectory(dir=SCRATCH) as folder:
        target = Path(folder)/OUTPUT.name
        browser,page,errors=launch(pw)
        pipe=None
        try:
            if '--check' not in sys.argv:
                pipe=encoder(target)
            demo=Tour(page,errors,pipe.stdin if pipe else None)
            demo.setup()
            navigate(demo)
            assert not errors,errors
        finally:
            if pipe:
                pipe.stdin.close()
                rc=pipe.wait()
            browser.close()
        if pipe:
            assert rc==0
            verify(target,demo.total)


if __name__=='__main__':
    render()
