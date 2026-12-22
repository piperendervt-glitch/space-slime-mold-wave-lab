"""Record the optical slow-motion controls and the field/sensor experiment.

Run python field_film.py after building LUNA60-Arena.html. Pass --check for
a dry run. Uses the Playwright clock, touch indicator and H.264 encoder of
film.py. No model, measured value, learned weight or trajectory is injected.
"""
import json
import math
from pathlib import Path
import subprocess as sp
import sys
from tempfile import TemporaryDirectory

from film import FPS, HEIGHT, WIDTH, Session, encoder, launch, sync_playwright

OUTPUT = Path(__file__).resolve().with_name('LUNA60-Field-iPhone.mp4')


class Tour(Session):
    def setup(self):
        self.page.context.set_offline(True)
        # Modal dialogs use a separate containing block for the pointer ring.
        self.page.evaluate("""()=>{
            function align(e) {
                const ring=document.querySelector('dialog:modal > i[style*="2147483647"]');
                if(!ring)return;
                const r=ring.getBoundingClientRect();
                ring.style.left=(2*e.clientX-r.x-r.width/2)+'px';
                ring.style.top=(2*e.clientY-r.y-r.height/2)+'px';
            }
            for(const event of ['pointerdown','pointermove'])addEventListener(event,align,true);
        }""")

    def tap(self, selector, hold):
        assert self.page.locator(selector).is_enabled(), selector
        self.press(selector)
        self.record(hold)

    def choose(self, selector, value, hold):
        self.point(selector)
        el = self.page.locator(selector)
        assert el.is_enabled(), selector
        el.select_option(value=value, force=True)
        self.record(hold)
        assert el.input_value() == value, (selector, value)

    def scrub(self, selector, start, end, hold):
        self.drag(self.point(selector, start), self.point(selector, end), hold)

    def ready(self, selector):
        for _ in range(5*FPS):
            if self.page.locator(selector).is_visible():
                return
            self.record(1/FPS)
        raise TimeoutError(selector)


def optics(demo):
    p = demo.page

    def cycles():
        return float(p.locator('.wiPhase').get_attribute('data-cycles'))

    def measures():
        return p.locator('.wiSpace').evaluate(
            'e=>[e.dataset.force,e.dataset.angle,e.dataset.hit,document.querySelector(".wiTime").innerText]')

    demo.mark('Earth orbit')
    demo.record(.9)
    demo.tap('#earthRoute', 1.25)
    demo.tap('#launch', .2)
    demo.ready('#odSky')
    demo.choose('#odRate', '4', 1.9)
    demo.tap('#odWhy', 1.2)
    assert '60 GHz' in p.locator('#beamDetail').inner_text()
    demo.tap('#beamDetail', 1.5)
    assert p.input_value('#wiRate') == '1'
    assert float(measures()[2]) > 0

    demo.mark('60 GHz comparison / quarter speed')
    initial = measures()
    start = cycles()
    demo.choose('#wiRate', '0.25', 2.)
    assert math.isclose(cycles()-start, 2*1.05*.25, abs_tol=.005)
    assert measures() == initial

    demo.scrub('#wiAngle', .03, .115, 1.)
    assert 22 < float(measures()[1]) < 42
    demo.tap('[data-wi="section"]', 1.25)
    demo.mark('Cross-section / 1:20 speed')
    initial = measures()
    start = cycles()
    demo.choose('#wiRate', '0.05', 2.15)
    assert math.isclose(cycles()-start, 2.15*1.05*.05, abs_tol=.002)
    demo.tap('[data-wi="pause"]', .8)

    demo.mark('Four 15-degree steps')
    start = cycles()
    for n in range(1,5):
        demo.tap('[data-wi="step"]', .38)
        assert math.isclose(cycles()-start, n/24, abs_tol=1e-9)
    assert measures() == initial
    demo.choose('#wiRate', '0.5', .35)
    assert math.isclose(cycles()-start, 4/24, abs_tol=1e-9)
    demo.tap('[data-wi="pause"]', .9)
    demo.tap('[data-wi="section"]', .9)
    assert measures() == initial
    demo.tap('#waveBack', .5)
    demo.tap('#x', .5)
    demo.tap('#odExit', .85)
    assert p.locator('#earthRoute').is_visible()


def field(demo):
    p = demo.page

    def playing():
        return p.get_attribute('#fdPlay', 'aria-pressed') == 'true'

    def play():
        if not playing():
            demo.tap('#fdPlay', .5)
        assert playing()

    def finish(verdict, peak):
        for _ in range(12*FPS):
            if not playing():
                break
            demo.record(1/FPS)
        assert not playing() and p.input_value('#fdSeek') == '120'
        assert p.locator('#fdStatus').inner_text() == verdict
        assert peak + ' mm' in p.locator('#fdScore b').inner_text()
        demo.mark(verdict+' / X '+p.locator('#fdX').inner_text()+' / peak '+peak+' mm')
        demo.record(1.85)

    demo.mark('Sensor and field experiment')
    demo.tap('#fieldStart', 1.85)
    demo.ready('#fdCanvas')
    assert p.input_value('#fdDesign') == 'lens'
    assert p.input_value('#fdScenario') == 'vary'
    demo.drag(demo.point('#fdCanvas', .65, .47), demo.point('#fdCanvas', .36, .55), 1.55)
    demo.record(.85)
    demo.choose('#fdMode', 'wave', 1.85)
    demo.tap('#fdReset', .65)
    demo.choose('#fdMode', 'intensity', 1.55)

    demo.mark('Train on the lens design')
    demo.tap('#fdTrain', 1.95)
    assert p.get_attribute('#fdTrain', 'data-trained') == 'true'
    assert p.input_value('#fdDesign') == 'lens'
    assert p.input_value('#fdPolicy') == 'sense'
    demo.mark('Varying illumination / field only')
    demo.choose('#fdRate', '180', .4)
    play()
    a = float(p.input_value('#fdSeek'))
    demo.choose('#fdMode', 'sensors', 2.8)
    assert float(p.input_value('#fdSeek')) != a
    demo.choose('#fdMode', 'wave', 2.1)
    demo.choose('#fdMode', 'intensity', 1.4)
    finish('達成', '0.22')

    demo.mark('Transverse impulse / field only')
    demo.choose('#fdScenario', 'shock', 1.25)
    assert p.input_value('#fdPolicy') == 'sense'
    demo.scrub('#fdSeek', .02, .47, 1.)
    play()
    finish('未達成', '17.88')

    demo.mark('Same impulse / rerun with position measurements')
    demo.scrub('#fdSeek', .98, .47, 1.)
    demo.choose('#fdPolicy', 'aid', 1.25)
    assert p.input_value('#fdScenario') == 'shock'
    play()
    finish('達成', '2.91')
    demo.mark('End')


def verify(target, frames):
    sp.run(['ffmpeg', '-xerror', '-v', 'error', '-i', str(target), '-f', 'null', '-'], check=True)
    info = json.loads(sp.check_output(['ffprobe', '-v', 'error', '-show_streams', '-of', 'json', str(target)]))
    video, = info['streams']
    assert video['codec_name'] == 'h264' and video['pix_fmt'] == 'yuv420p'
    assert (video['width'], video['height']) == (2*WIDTH, 2*HEIGHT)
    assert int(video['nb_frames']) == frames
    assert abs(float(video['duration'])-frames/FPS) < 1e-4
    data = target.read_bytes()
    assert 0 < data.index(b'moov') < data.index(b'mdat')
    target.replace(OUTPUT)
    print(OUTPUT.name, frames/FPS, 's', len(data), 'bytes', flush=True)


def render():
    with sync_playwright() as pw, TemporaryDirectory(dir=OUTPUT.parent) as temp:
        target = Path(temp) / OUTPUT.name
        browser, page, errors = launch(pw)
        pipe = None
        try:
            if '--check' not in sys.argv:
                pipe = encoder(target)
            demo = Tour(page, errors, pipe.stdin if pipe else None)
            demo.setup()
            optics(demo)
            field(demo)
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
