"""Record the offline #097 sunlight experiment for iPhone playback.

Use python sun_film.py --check for a rehearsal, python sun_film.py to encode.
Requires built Arena, Chrome, Playwright, FFmpeg and ffprobe as in film.py.
The browser clock advances at 20 fps. Long waits for the actual simulation
worker are trimmed. No recorded trajectory, score or UI label is substituted.
"""
import json
from pathlib import Path
import subprocess as sp
import sys
from tempfile import TemporaryDirectory
from time import monotonic

from field_film import Tour
from film import FPS, WIDTH, HEIGHT, SCRATCH, encoder, launch, sync_playwright

OUTPUT = Path(__file__).resolve().with_name('LUNA60-Sun097-iPhone.mp4')


def navigate(demo):
    p = demo.page
    value = p.input_value

    def ready():
        start = monotonic()
        while not p.evaluate("document.querySelector('#svWait')?.hidden===true"):
            assert not demo.errors, demo.errors
            if monotonic() - start > 50:
                raise TimeoutError(p.inner_text('#sunView'))
            p.clock.fast_forward(25)
            p.wait_for_timeout(25)
        p.clock.fast_forward(60)
        assert not demo.errors, demo.errors
        assert p.locator('#panel').evaluate('el=>el.scrollWidth<=el.clientWidth+2')
        text = p.inner_text('#sunView')
        assert all(s not in text for s in ('NaN','Infinity','undefined')), text

    def choose(key, target):
        if value(key) != target:
            demo.choose(key, target, .15)
            ready()

    def mark(label):
        demo.mark(' / '.join([label, value('#svPick'), value('#svCompare'),
                              p.inner_text('#svClock'), p.inner_text('#svStatus')]))
        if '--check' in sys.argv:
            p.screenshot(path=SCRATCH/('sun-film-'+label+'.jpg'),type='jpeg',quality=94,scale='css')

    def comparison(label, last=False):
        panel = p.locator('#panel')
        target = p.locator('#sunView').evaluate("""el=>Math.max(0,
            el.querySelector('.svStage').getBoundingClientRect().top-10,
            el.querySelector('#svComment').getBoundingClientRect().bottom-innerHeight+20)""")
        if target > 0:
            demo.record(.55, lambda t: panel.evaluate('(el,y)=>el.scrollTop=y', t*target))
        mark(label+'-comparison')
        demo.record(1.55)
        if target > 0 and not last:
            demo.record(.5, lambda t: panel.evaluate('(el,y)=>el.scrollTop=y', (1-t)*target))

    def flight(label, canvas):
        choose('#svRate', '4')
        demo.record(.65)
        mark(label+'-start')
        demo.tap('#svPlay', .55)
        assert float(value('#svSeek')) > 0
        start = demo.point(canvas, .65, .46)
        end = demo.point(canvas, .41, .60)
        demo.drag(start, end, 1.25)
        for _ in range(6*FPS):
            if float(value('#svSeek')) >= float(p.get_attribute('#svSeek','max')) - 1e-4:
                break
            demo.record(1/FPS)
        assert float(value('#svSeek')) >= float(p.get_attribute('#svSeek','max')) - 1e-4
        mark(label+'-end')
        demo.record(.95)

    demo.mark('Launch')
    demo.record(1.35)
    demo.tap('#sunStart', .3)
    ready()
    best = p.evaluate('SunData.best')
    reverse = p.evaluate("SunData.cases.findIndex(item=>item.dv>0)")
    assert best != '097' and reverse >= 0
    choose('#svCase','0')
    choose('#svDays','1096')
    choose('#svLimit','10000')
    choose('#svPick','097')
    choose('#svCompare','locked')
    demo.tap('#svShape', .3)
    demo.tap('button[data-end="7200"]', .4)
    choose('#svPlotType','angle')
    flight('free-spin','#svBody')

    choose('#svPlotType','x')
    demo.tap('button[data-end="0"]', .65)
    demo.tap('#svOrbit', .45)
    flight('ancestor','#svGlobe')
    demo.tap('#svJump', 1.05)
    mark('ancestor-exit')
    comparison('ancestor')

    choose('#svPick',best)
    choose('#svCompare','ancestor')
    demo.tap('#svShape', .75)
    demo.drag(demo.point('#svBody', .38, .48), demo.point('#svBody', .64, .54), 1.15)
    demo.record(.5)
    demo.tap('#svOrbit', .55)
    flight('descendant','#svGlobe')
    assert p.inner_text('#svStatus') == '維持'
    comparison('descendant')
    choose('#svCase',str(reverse))
    assert value('#svPick') == best
    flight('opposite','#svGlobe')
    demo.tap('#svJump', 1.75)
    mark('opposite-exit')
    assert '離脱' in p.inner_text('#svStatus')
    comparison('opposite', last=True)
    demo.mark('End')


def verify(target, frames):
    sp.run(['ffmpeg','-xerror','-v','error','-i',str(target),'-f','null','-'], check=True)
    streams = json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(target)]))
    video, = streams['streams']
    assert video['codec_name']=='h264' and video['pix_fmt']=='yuv420p'
    assert (video['width'],video['height']) == (2*WIDTH,2*HEIGHT)
    assert int(video['nb_frames']) == frames and abs(float(video['duration'])-frames/FPS)<1e-4
    data = target.read_bytes()
    assert 0<data.index(b'moov')<data.index(b'mdat') and len(data)<10_000_000
    assert 29 <= frames/FPS <= 45
    target.replace(OUTPUT)
    print(OUTPUT.name, frames/FPS, 's', frames, 'frames', len(data), 'bytes', flush=True)


def render():
    SCRATCH.mkdir(exist_ok=True)
    with sync_playwright() as pw, TemporaryDirectory(dir=SCRATCH) as folder:
        target = Path(folder)/OUTPUT.name
        browser, page, errors = launch(pw)
        pipe = None
        try:
            if '--check' not in sys.argv:
                pipe = encoder(target)
            demo = Tour(page, errors, pipe.stdin if pipe else None)
            demo.setup()
            navigate(demo)
            assert not errors, errors
        finally:
            if pipe:
                pipe.stdin.close()
                rc = pipe.wait()
            browser.close()
        if pipe:
            assert rc == 0
            verify(target, demo.total)


if __name__ == '__main__':
    render()
