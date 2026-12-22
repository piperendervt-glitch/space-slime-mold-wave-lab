"""Render the actual SW29 viewer on a portrait viewport, without overlays.

Run build.py first. Requires Python Playwright with Chromium and FFmpeg/libx264.
Uses the UI's computed trajectory, including unconstrained rotation.
"""
from math import cos, pi
from pathlib import Path
import csv
import os
import subprocess as sp
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parent
APP=ROOT/'LUNA60-Assembly.html'
OUTPUT=ROOT/'LUNA60-Assembly-iPhone.mp4'
FPS=16
# Fit the existing telemetry table on a single screen. Scroll to the face
# powers for the final L-shaped two-panel test.
STYLE="""aside{height:379px;scrollbar-width:none}section{padding-block:5px}
section:last-child{padding-bottom:19px}#grid{gap:3px 3px}#faces{margin-top:4px;gap:3px}
#heat{margin-top:5px!important}#acc{font-size:24px}.legend i{display:inline}
.overlay{right:7px}.overlay button{padding-inline:5px}.legend{font-size:10px}
"""
# Shape, start/end camera azimuths, elevation, zoom and end time in the lab.
SHAPES=[
  ('plate',19,60,35,1.16,180),
  ('edge2',60,29,27,1.07,180),
  ('cross2',29,68,33,1.11,180),
  ('corner3',50,27,30,1.07,300),
  ('cross3',27,62,31,1.08,180),
  ('cube',62,20,26,1.08,180)
]


def launch(pw):
    chrome=Path(os.environ.get('CHROME_BIN','C:/Program Files/Google/Chrome/Application/chrome.exe'))
    b=pw.chromium.launch(executable_path=str(chrome) if chrome.is_file() else None,headless=True)
    p=b.new_page(viewport={'width':390,'height':906},device_scale_factor=2)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    p.on('request',lambda r:errors.append(r.url) if r.url.startswith(('http:','https:')) else None)
    p.goto(APP.as_uri())
    p.wait_for_function('!!window.assembly',timeout=10000)
    p.evaluate('document.fonts.ready.then(()=>{assembly.play(false);assembly.render(0)})')
    p.add_style_tag(content=STYLE)
    assert p.is_hidden('#notice') and p.evaluate("!!document.querySelector('#model').getContext('webgl2')")
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    return b,p,errors


def encoder(path):
    return sp.Popen(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','image2pipe',
        '-framerate',str(FPS),'-vcodec','mjpeg','-i','-','-an',
        '-vf','scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p',
        '-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
        '-c:v','libx264','-preset','medium','-crf','18','-maxrate','1280k','-bufsize','1800k',
        '-profile:v','high','-level','4.1','-movflags','+faststart','-tag:v','avc1',str(path)],stdin=sp.PIPE)


def ease(t):
    return .5-.5*cos(pi*max(0.,min(1.,t)))


def positions():
    with (ROOT/'dynamic-tracks.csv').open(encoding='utf8',newline='') as f:
        return {(r['id'],tuple(int(r['beam_'+x]) for x in 'xyz'),int(r['t_s'])):r
                for r in csv.DictReader(f) if r['duration_s']=='300'}


def verify(page,reference,key,direction,seconds):
    state=page.evaluate('assembly.state()')
    assert state['current']==key and state['clock']==seconds and state['free']
    assert not state['playing'] and state['rho']==.65 and state['flux']==1361
    row=reference[key,direction,seconds]
    for name,prefix in [('q','q'), ('p','p_m'), ('v','v_m_s'), ('omega','omega_rad_s')]:
        for x,u in zip('xyzw',state['present'][name]):
            assert abs(u-float(row[prefix+'_'+x]))<1.e-10,(key,name,x)
    assert abs(state['power']-float(row['in_W']))<1.e-9
    assert page.evaluate("document.querySelector('#grid').getBoundingClientRect().bottom<=document.querySelector('footer').getBoundingClientRect().top")


def motion(page,total,key,start,stop,tilt,zoom,end,normal=False):
    speed=30 if normal else 60
    page.evaluate("""([id,speed])=>{
        assembly.select(id)
        document.querySelector('#speed').value=speed+'×'
        document.querySelector('aside').scrollTop=0
    }""",[key,speed])
    frames=end*FPS//speed
    for j in range(frames+1):
        fraction=j/frames
        yaw=start+(stop-start)*ease(fraction)
        scroll=ease((fraction-.12)/.13) if normal else 0.
        page.evaluate("""([t,yaw,tilt,zoom,ms,scroll])=>{
            assembly.seek(t)
            assembly.camera(yaw,tilt,zoom)
            const panel=document.querySelector('aside')
            panel.scrollTop=(panel.scrollHeight-panel.clientHeight)*scroll
            assembly.render(ms)
        }""",[fraction*end,yaw,tilt,zoom,total*1000/FPS,scroll])
        copies=(23 if normal else 5) if j==frames else 4 if j==0 else 1
        total+=copies
        yield copies


def render():
    reference=positions()
    with sync_playwright() as pw, TemporaryDirectory(dir=ROOT) as folder:
        target=Path(folder)/OUTPUT.name
        b,p,errors=launch(pw)
        pipe=encoder(target)
        total=0

        def grab(count=1):
            nonlocal total
            image=p.screenshot(type='jpeg',quality=94)
            pipe.stdin.write(image*count)
            total+=count
            assert not errors,errors

        try:
            p.evaluate("assembly.light([-1,-2,-3])")
            for scene in SHAPES:
                for copies in motion(p,total,*scene):grab(copies)
                verify(p,reference,scene[0],(-1,-2,-3),scene[-1])
                print(scene[0],total/FPS,'s',flush=True)

            # The explode view is an illustration of the same joined geometry.
            p.evaluate("()=>{assembly.seek(0);document.querySelector('#split').click()}")
            assert p.get_attribute('#split','aria-pressed')=='true'
            for j in range(3*FPS):
                u=ease(j/(3*FPS-1))
                p.evaluate("([u,t])=>{assembly.camera(20+61*u,26+9*u,1.09);assembly.render(t)}",[u,total*1000/FPS])
                grab()
            p.evaluate("""()=>{
                document.querySelector('#split').click()
                document.querySelector('#compare').click()
                document.activeElement.blur()
            }""")
            assert p.is_visible('#ranking') and p.locator('#compareRows tr').count()==6
            assert p.evaluate("document.querySelector('#ranking').scrollWidth<=document.querySelector('#ranking').clientWidth")
            grab(round(3.5*FPS))
            print('cube exploded + six-way comparison',total/FPS,'s',flush=True)
            p.evaluate("()=>{document.querySelector('#ranking').close();assembly.light([0,0,1])}")
            # Fixed camera, so the apparent rotation here comes from optical torque.
            for copies in motion(p,total,'edge2',58,58,23,1.04,300,normal=True):grab(copies)
            verify(p,reference,'edge2',(0,0,1),300)
            assert p.evaluate("document.querySelector('#heat').getBoundingClientRect().bottom<=document.querySelector('footer').getBoundingClientRect().top")
            print('edge2 +Z',total/FPS,'s',flush=True)
        finally:
            pipe.stdin.close()
            rc=pipe.wait()
            b.close()
        assert rc==0 and 35<=total/FPS<=45
        sp.run(['ffmpeg','-xerror','-v','error','-i',str(target),'-f','null','-'],check=True)
        data=target.read_bytes()
        assert 0<data.index(b'moov')<data.index(b'mdat') and len(data)<7_600_000
        target.replace(OUTPUT)
        print(OUTPUT.name,total/FPS,'s',len(data),'bytes')


if __name__=='__main__':
    render()
