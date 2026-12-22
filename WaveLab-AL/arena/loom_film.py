"""Capture a mobile design session in the offline tether editor.

Requires film.py, Python Playwright, Chrome and FFmpeg. All topology changes
are made with pointer events. The slider replays the editor's computed states.
"""
import json
from pathlib import Path
import subprocess as sp
from tempfile import TemporaryDirectory

from film import FPS, HEIGHT, WIDTH, SCRATCH, Session, encoder, launch, sync_playwright

OUTPUT = Path(__file__).with_name('LUNA60-Loom-iPhone.mp4')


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

    canvas = p.locator('#loomCanvas')

    def snapshot():
        return canvas.evaluate('c=>c.snapshot()')

    def projected(position):
        x, y = canvas.evaluate("""(c,point)=>{
            const [x,y]=c.project(point)
            const rect=c.getBoundingClientRect()
            return [x+rect.left,y+rect.top]
        }""", position)
        assert 0<x<WIDTH and 0<y<HEIGHT, (position,x,y)
        return x,y

    def tap(position, hold=.4):
        p.mouse.move(*projected(position))
        p.mouse.down()
        demo.record(.15)
        p.mouse.up()
        demo.record(hold)

    def topology(label, nodes, links):
        current = snapshot()
        assert len(current['points'])==nodes and len(current['edges'])==links, current
        demo.mark(f'{label}: {nodes} nodes, {links} links')

    def shape(name, hold=1.25):
        press(f'[data-shape="{name}"]', hold)

    def tool(name):
        press(f'[data-tool="{name}"]', .55)

    def turn(seconds, reverse=False):
        a, b = (.73,.31) if reverse else (.27,.69)
        demo.drag(demo.point('#loomCanvas',a,.58), demo.point('#loomCanvas',b,.44), seconds)

    def tilt(goal, seconds, axis='#lmTilt'):
        el = p.locator(axis)
        if not el.is_visible():
            press('[data-panel="angles"]', .8)
        bounds=el.bounding_box()
        def point(degrees):
            return (bounds['x']+7+(bounds['width']-14)*degrees/360, bounds['y']+bounds['height']/2)
        demo.drag(point(float(el.input_value())), point(goal), seconds)
        value=float(el.input_value())
        assert abs(value-goal)<8, value
        demo.mark(axis+' '+el.input_value()+' degrees')
        demo.record(.65)

    def play(seconds):
        demo.press('#lmPlay')
        scrub = p.locator('#lmScrub')
        for _ in range(FPS*3):
            demo.record(1/FPS)
            if scrub.is_visible():
                break
        assert scrub.is_visible()
        frames = round(seconds*FPS)
        for i in range(frames):
            scrub.evaluate("""(el,n)=>{
                el.value=n
                el.dispatchEvent(new Event('input',{bubbles:true}))
            }""",round(1000*i/(frames-1)))
            demo.record(1/FPS)
        assert scrub.input_value()=='1000'
        demo.mark(p.locator('#lmStats').inner_text().replace('\n',' '))
        demo.record(1.45)
        press('#lmStop', .85)

    demo.mark('Tether editor')
    demo.record(1.6)
    press('#loomStart', 2.)
    shape('triangle')
    shape('square')
    shape('ring', 1.5)
    shape('cube', 1.6)
    tool('orbit')
    turn(2.4)
    demo.record(.8)

    shape('blank', .85)
    press('[data-camera="xz"]', .6)
    tool('add')
    a, b, c, d = [-2,0,2],[2,0,2],[2,0,-2],[-2,0,-2]
    for point in (a,b,c,d,a):
        tap(point,.55)
    topology('Closed loop',4,4)
    tool('link')
    tap(a)
    tap(c)
    topology('Braced loop',4,5)
    tool('cut')
    tap([0,0,0], .65)
    topology('Cut brace',4,4)
    press('#lmUndo', .55)
    topology('Restored',4,5)
    tool('move')
    demo.drag(projected(b),projected([3,0,1]),1.8)
    demo.record(.7)
    topology('Edited',4,5)
    assert [3,0,1] in snapshot()['points']
    press('[data-camera="iso"]', .7)
    tilt(135,2.75)
    demo.mark('Custom shape under load')
    play(5.6)

    shape('square', .85)
    press('[data-align="flat"]', 1.2)
    press('[data-align="upright"]', 1.25)
    press('[data-align="face"]', 1.15)
    shape('cube', .85)
    tilt(360, 3.7)
    demo.mark('Cube under load')
    play(6.)
    shape('line',1.35)
    tilt(55,1.65,'#lmTurn')
    p.locator('#lmWorld').select_option(value='sun',force=True)
    demo.record(1.25)
    press('[data-panel="setup"]', .65)
    p.locator('#lmUnit').select_option(value='100000',force=True)
    demo.record(.65)
    press('#lmForces',1.15)
    demo.mark('Solar test')
    play(4.5)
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
