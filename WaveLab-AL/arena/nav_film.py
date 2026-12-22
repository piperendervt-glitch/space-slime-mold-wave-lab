"""Record a portrait tour of five positioning experiments in the built Arena.

Use python nav_film.py --check for the offline UI rehearsal and omit --check
to encode the portrait MP4. Requires the dependencies described in film.py.
The Playwright clock advances the original game. Only visible controls are
operated and the film has no extra labels or simulated data.
"""
import json
from pathlib import Path
import subprocess as sp
import sys
from tempfile import TemporaryDirectory

from field_film import Tour
from film import FPS, WIDTH, HEIGHT, SCRATCH, encoder, launch, sync_playwright

OUTPUT = Path(__file__).resolve().with_name('LUNA60-Navigation-iPhone.mp4')
STAGES = ('map', 'memory', 'array', 'earth', 'sun')


def navigate(demo):
    p = demo.page

    def playing():
        return p.get_attribute('#nvPlay', 'aria-pressed') == 'true'

    def position():
        return float(p.input_value('#nvSeek'))

    def end():
        return float(p.get_attribute('#nvSeek', 'max'))

    def move_view(direction):
        start = demo.point('#nvCanvas', .5+.11*direction, .46)
        stop = demo.point('#nvCanvas', .5-.11*direction, .54)
        demo.drag(start, stop, 1.55)

    def flight(stage, direction, control=False):
        contrast = 'multi' if stage == 'array' else 'uniform'
        label = stage + (' ' + contrast if control else '')
        demo.mark(label)
        if p.input_value('#nvStage') != stage:
            demo.tap('#nvNext', .45)
        if stage == 'memory' and p.input_value('#nvTest') != 'beam':
            demo.choose('#nvTest', 'beam', .65)
        assert p.input_value('#nvStage') == stage
        if control:
            demo.choose('#nvTest', contrast, .45)
        assert p.locator('#nvCanvas').is_visible()
        assert position() == 0 and end() > 0 and not playing(), label
        rate = '4' if control else '2'
        if p.input_value('#nvRate') != rate:
            demo.choose('#nvRate', rate, .25)
        demo.record(.75 if control else 1.1)
        demo.tap('#nvPlay', .65)
        assert playing() and position() > 0, label
        if not control:
            move_view(direction)
        # Capture the complete replay without replacing any simulation values.
        for _ in range(9*FPS):
            if not playing():
                break
            demo.record(1/FPS)
        assert not playing() and position() == end(), (label, position(), end())
        assert p.locator('#panel').evaluate('el=>el.scrollWidth<=el.clientWidth+2')
        assert all(s not in p.inner_text('#panel') for s in ('NaN', 'Infinity', 'undefined'))
        demo.mark(f'{label} end / {position():g}')
        demo.record(1.85 if control else 2.1)

    demo.mark('Launch')
    demo.record(1.)
    demo.tap('#navStart', .6)
    demo.ready('#nvStage')
    for stage in STAGES:
        flight(stage, -1 if stage == 'earth' else 1)
        if stage == 'memory':
            demo.mark('Memory success, seed 615')
            p.select_option('#nvExample', '0')
            demo.record(8.0)
            assert position() == end() and '4.87 mm' in p.inner_text('#nvTable')
            # Restore seed 603 for the remaining paired examples.
            p.select_option('#nvExample', '1')
        if stage in ('map', 'array'):
            flight(stage, 0, control=True)
    demo.mark('End')


def verify(target, total):
    sp.run(['ffmpeg', '-xerror', '-v', 'error', '-i', str(target), '-f', 'null', '-'], check=True)
    metadata = json.loads(sp.check_output(['ffprobe', '-v', 'error', '-show_streams', '-of', 'json', str(target)]))
    video, = metadata['streams']
    assert video['codec_name'] == 'h264' and video['pix_fmt'] == 'yuv420p'
    assert (video['width'], video['height']) == (2*WIDTH, 2*HEIGHT)
    assert int(video['nb_frames']) == total
    assert abs(float(video['duration'])-total/FPS) < 1e-4
    data = target.read_bytes()
    assert 0 < data.index(b'moov') < data.index(b'mdat')
    target.replace(OUTPUT)
    print(OUTPUT.name, total/FPS, 's', len(data), 'bytes', flush=True)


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
