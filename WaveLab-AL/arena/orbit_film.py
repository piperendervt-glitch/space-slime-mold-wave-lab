"""Capture the full orbit for two frozen seven-unit designs, entirely offline.

Run python orbit_film.py --check for a UI dry run, or omit --check to
save the silent portrait MP4. Requirements match film.py. The game
computes both trajectories in the browser from the two design files.
"""
import json
from pathlib import Path
import subprocess as sp
import sys
from tempfile import TemporaryDirectory
from time import monotonic, sleep

from film import FPS, HEIGHT, WIDTH, SCRATCH, Session, encoder, launch, sync_playwright

OUTPUT = Path(__file__).with_name('LUNA60-FullOrbit-iPhone.mp4')


def setup(demo):
    """Load both designs into the same deployment via the normal UI."""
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
    demo.press('#loomStart')
    demo.record(.2)
    for preset in ['359','Trained']:
        demo.press('#lmFile')
        p.locator('#lmInput').set_input_files(OUTPUT.with_name('Tether-Star7-'+preset+'.json'))
        demo.record(.2)
        assert p.locator('#loomCanvas').evaluate('c=>c.snapshot().points.length===7')
        demo.press('#lmQueueAdd')
        demo.record(.2)
    demo.press('#lmTrials')
    demo.record(.2)
    assert p.locator('#ltCards input:checked').count()==2
    p.locator('#ltEarth').scroll_into_view_if_needed()
    demo.press('#ltEarth')
    timeout=monotonic()+25
    while not p.locator('#lfScrub').count():
        if monotonic()>timeout:
            raise TimeoutError('Two-design deployment did not finish')
        demo.record(1/FPS)
        sleep(.01)
    assert p.locator('#lfPick option').count()==2
    assert p.locator('#lfScrub').get_attribute('max')=='1440'
    p.locator('#lfPick').select_option('1',force=True)
    p.locator('#lfSpeed').select_option('4',force=True)
    demo.press('#lfReset')
    demo.record(.25)


def scenes(demo):
    p=demo.page

    def press(key,seconds):
        demo.press(key)
        demo.record(seconds)

    def show(frame,seconds):
        assert p.locator('#lfScrub').input_value()==str(frame)
        demo.mark(' '.join(p.locator('#lf'+name).inner_text()
                           for name in ['Time','Status','Position','Reason']))
        demo.record(seconds)

    def event(key,frame,seconds):
        demo.press('#lf'+key)
        show(frame,seconds)

    def selection(index):
        assert p.locator('#lfPick').input_value()==str(index)
        demo.mark(p.locator('#lfPick option:checked').inner_text())

    # Trained initial pose. Compare the original short test with the full arc.
    selection(1)
    demo.record(1.15)
    press('#lfPlay',1.05)
    event('Checkpoint',120,2.45)
    assert '275' in p.locator('#lfPosition').inner_text()
    event('Breach',146,1.8)
    press('#lfDiagnose',1.15)
    press('#ldJump',1.1)
    assert p.locator('#ldScrub').input_value()=='146'
    demo.mark(p.locator('#ldCause').inner_text())
    p.locator('#ldLayer').select_option('displacement',force=True)
    demo.record(1.6)
    press('#ldClose',.45)
    press('#lfPlay',3.55)
    event('Peak',1157,1.5)
    press('#lfPlay',3.1)
    show(1440,1.45)

    # Manually selected upright pose, no active thrust. Re-entry does not
    # erase the earlier breach of the continuous retention criterion.
    press('#lfReset',.45)
    press('#lfPrev',1.2)
    selection(0)
    event('Checkpoint',120,1.35)
    assert '275' in p.locator('#lfPosition').inner_text()
    assert p.inner_text('#lfStrain')=='0%'
    event('Breach',146,1.3)
    press('#lfPlay',3.8)
    event('Peak',720,1.8)
    press('#lfPlay',2.8)
    event('Return',1295,1.9)
    press('#lfPlay',1.7)
    show(1440,2.0)
    assert p.locator('#lfOrbit').get_attribute('data-failed')=='2'


def render():
    SCRATCH.mkdir(exist_ok=True)
    with sync_playwright() as pw, TemporaryDirectory(dir=SCRATCH) as folder:
        target=Path(folder)/OUTPUT.name
        browser,page,errors=launch(pw)
        pipe=None
        demo=Session(page,errors,None)
        try:
            setup(demo)
            demo.total=0
            if '--check' not in sys.argv:
                pipe=encoder(target)
                demo.stream=pipe.stdin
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
