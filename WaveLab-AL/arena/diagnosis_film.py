"""Record real local editor, force diagnostics, refit and Earth deployment.
Usage: python diagnosis_film.py --check for an offline UI dry run, or omit the
option to encode silent H.264 footage. Requires film.py, Chrome, Playwright
and FFmpeg. Only the touch ring is added to the interface.
"""
import json
from pathlib import Path
import subprocess as sp
import sys
from tempfile import TemporaryDirectory
from time import monotonic, sleep

from film import FPS, HEIGHT, WIDTH, SCRATCH, Session, encoder, launch, sync_playwright

OUTPUT = Path(__file__).with_name('LUNA60-Forces-iPhone.mp4')


def scenes(demo):
    p = demo.page
    p.context.set_offline(True)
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

    def scroll(selector, endpoint, seconds=.65):
        el=p.locator(selector)
        start,maximum=el.evaluate('e=>[e.scrollTop,e.scrollHeight-e.clientHeight]')
        end=round(maximum*endpoint)
        if abs(start-end)>10:
            demo.record(seconds,lambda t:el.evaluate('(e,n)=>e.scrollTop=n',round(start+(end-start)*t)))
            demo.record(.35)

    def wait(js, timeout=12):
        end=monotonic()+timeout
        while not p.evaluate(js):
            if monotonic()>end:
                raise TimeoutError(js)
            demo.record(1/FPS)
            if demo.stream is None:
                sleep(.01)
        demo.record(.1)

    def point(pos):
        return p.locator('#loomCanvas').evaluate("""(c,q)=>{
          const [left,top]=c.project(q),b=c.getBoundingClientRect()
          return [b.left+left,b.top+top]
        }""", pos)

    def fly(button, expected):
        demo.press(button)
        wait("!!document.querySelector('#lfScrub')")
        p.click('#lfShort')
        p.locator('#lfSpeed').select_option('4',force=True)
        demo.record(5.25)
        assert p.locator('#lfScrub').input_value()=='120'
        txt=p.locator('#lfStatus').inner_text()
        demo.mark(txt+' '+p.locator('#lfPosition').inner_text())
        assert txt==('短期合格' if expected=='成功' else expected)
        demo.record(1.6)

    def layer(k, t=1.4):
        p.locator('#ldLayer').select_option(k,force=True)
        demo.record(t)

    # Begin the recording only after the starting geometry is loaded.
    output=demo.stream
    demo.stream=None
    demo.press('#loomStart')
    demo.record(.2)
    # Reconstruct the first screenshot as a plain editor file. The game
    # evaluates the geometry without any preloaded labels or trajectories.
    design=p.evaluate("""()=>{
        const d=LoomModel.shape('blank','earth')
        d.name='custom'
        d.points=[[0,0,0],[2,0,-3],[4,0,0],[2,0,3],[-2,0,3],[-4,0,0],[-2,0,-3]]
        d.edges=Array.from({length:6},(_,i)=>[0,i+1])
        LoomModel.orient(d,[90,0,359])
        return d
    }""")
    p.locator('#lmInput').set_input_files(dict(name='Star7.json', mimeType='application/json',
                                               buffer=json.dumps(design).encode()))
    wait('document.querySelector("#loomCanvas").snapshot().points.length===7')
    demo.stream=output
    demo.total=0
    demo.mark('Seven beads, six tethers')
    demo.record(1.8)
    fly('#lmLaunch','失敗')
    assert '407' in p.locator('#lfPosition').inner_text()
    press('#lfDiagnose',1.9)
    press('[data-ld-camera=xy]',1.45)
    layer('tidal',1.4)
    layer('tension',1.25)
    layer('displacement',1.45)
    press('#ldStart',.6)
    p.locator('#ldSpeed').select_option('4',force=True)
    press('#ldPlay',2.05)
    press('#ldJump',1.7)
    demo.mark(p.locator('#ldCause').inner_text())
    press('#ldEdit',.75)
    press('[data-align=upright]',.65)
    press('[data-camera=xy]',.85)
    for x,y in [(1,1),(-1,1),(-1,-1),(1,-1)]:
        demo.drag(point([2*x,3*y,0]),point([3*x,2*y,0]),.72)
        demo.record(.25)
    points=p.locator('#loomCanvas').evaluate('c=>c.snapshot().points')
    demo.mark(str(points))
    assert all(abs(a)==3 and abs(b)==2 and c==0 for a,b,c in points if b)
    press('[data-panel=angles]',.55)
    fly('#lmLaunch','成功')
    assert '268' in p.locator('#lfPosition').inner_text()
    press('#lfBack',.8)
    press('[data-align=face]',.7)
    press('[data-camera=iso]',1.3)
    fly('#lmLaunch','失敗')
    press('#lfDiagnose',1.4)
    press('#ldJump',1.6)
    layer('tension',1.3)
    layer('coriolis',1.35)
    press('#ldLearn',.7)
    assert p.locator('#ltMethod').input_value()=='fit'
    assert p.locator('#ltTrials').input_value()=='3000'
    assert p.locator('#ltChecks').input_value()=='64'
    p.locator('#ltSeed').fill('604',force=True)
    p.locator('#ltSeed').blur()
    demo.record(1.7)
    demo.mark('3,000 training runs')
    demo.press('#ltTrain')
    scroll('.ltGrid',0)
    wait('!document.querySelector(".ltProgress") && !!document.querySelector(".ltReport b")',90)
    demo.mark(p.locator('#ltDetails').inner_text())
    assert p.locator('#ltSamples').count()==1
    assert '64 / 64' in p.locator('#ltDetails').inner_text()
    demo.record(3.2)
    scroll('.ltGrid',1)
    demo.record(1.25)
    fly('#ltEarth','成功')
    press('#lfDiagnose',1.5)
    press('#ldJump',1.45)
    layer('displacement',1.7)
    demo.mark('Finished')


def render():
    SCRATCH.mkdir(exist_ok=True)
    with sync_playwright() as pw, TemporaryDirectory(dir=SCRATCH) as folder:
        target=Path(folder)/OUTPUT.name
        browser,page,errors=launch(pw)
        pipe=None if '--check' in sys.argv else encoder(target)
        demo=Session(page,errors,pipe.stdin if pipe else None)
        try:
            scenes(demo)
            assert not errors,errors
        finally:
            if pipe:
                pipe.stdin.close()
                rc=pipe.wait()
            browser.close()
        if pipe:
            assert rc==0
            sp.run(['ffmpeg','-xerror','-v','error','-i',str(target),'-f','null','-'],check=True)
            metadata=json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(target)]))
            video,=metadata['streams']
            assert video['codec_name']=='h264' and video['pix_fmt']=='yuv420p'
            assert (video['width'],video['height'])==(2*WIDTH,2*HEIGHT)
            assert int(video['nb_frames'])==demo.total and abs(float(video['duration'])-demo.total/FPS)<1e-4
            data=target.read_bytes()
            assert 0<data.index(b'moov')<data.index(b'mdat')
            target.replace(OUTPUT)
            print(OUTPUT.name,demo.total/FPS,'s',len(data),'bytes',flush=True)


if __name__=='__main__':
    render()
