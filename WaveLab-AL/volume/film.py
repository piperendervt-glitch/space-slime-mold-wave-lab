"""Render the offline, mobile-size UI with deterministic time and camera motion.

Requires the built LUNA60-Volume.html, Playwright Chromium and FFmpeg with x264.
Uses only the viewer's own interpolation. No extra captions or image layers.
"""
import json
from math import cos, pi
import os
from pathlib import Path
import subprocess as sp
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
APP = ROOT/'LUNA60-Volume.html'
OUTPUT = ROOT/'LUNA60-Volume-iPhone.mp4'
FPS = 16
WIDTH, HEIGHT = 390, 898

# Stage, case index, stable data key, expected pass, clip duration (s).
SCENES = [
    (17, 0, 'turn', True, 4.5),
    (18, 0, 'cross', False, 4.5),
    (18, 2, 'handoff', True, 4.5),
    (19, 10, 'cube-active-flat_xy', False, 5.5),
    (19, 11, 'cube-active-flat', True, 8.5),
    (19, 8, 'shell-active-normal', True, 6.5),
    (20, 3, 'twins-active-coast', False, 6.5),
    (20, 2, 'twins-active-normal', True, 8.),
    (21, 0, 'direct', False, 6.5),
    (21, 1, 'avoid', True, 7.5)
]


def ease(x):
    return .5 - .5*cos(pi*min(1., max(0., x)))


def angle(n, k, t):
    """The paired trials follow identical camera paths."""
    f = ease(t)
    if n == 17:
        return -8 + 42*f, 10 + 15*f, 1.
    if n == 18:
        return -15 + 35*f, 13 + 10*f, 1.
    if n == 19 and k in (10, 11):
        # Begin level with the initial plane and tilt up to show all three axes.
        return -8 + 101*ease((t-.12)/.88), 42*ease((t-.14)/.56), 1.
    if n == 19:
        return 93 + 108*f, 32 - 27*f, 1.
    if n == 20:
        return 15 + 29*f, 5 + 16*f, 1.
    return -16 + 23*f, 45 + 20*ease(t/.5) - 12*ease((t-.65)/.35), 1.14


def shots(n, k, seconds, frames):
    duration = int(seconds*FPS)
    # Pause on the route overlap / tightest clearance as well as each endpoint.
    focus, delay = None, 0
    if n == 18 and k == 2:
        focus, delay = .5, 8
    if n == 21:
        focus, delay = min(frames, key=lambda f:f['value'])['t']/frames[-1]['t'], 8
    start, end = 5, 13
    steps = duration - start - end - delay
    mid = round(focus*(steps-1)) if focus is not None else -1
    for j in range(steps):
        t = j/(steps-1)
        if n == 19 and k == 8:
            # Cover more of the initial settling of the shell.
            t = .36*t + .64*t**2
        if j == mid:
            t = focus
        copies = 1 + (start if j == 0 else end if j == steps-1 else delay if j == mid else 0)
        yield t, copies, angle(n, k, j/(steps-1))


def encoder(path):
    return sp.Popen(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','image2pipe',
        '-framerate',str(FPS),'-vcodec','mjpeg','-i','-','-an',
        '-vf','scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p',
        '-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
        '-c:v','libx264','-preset','medium','-crf','18','-maxrate','1300k','-bufsize','2100k',
        '-profile:v','high','-level','4.1','-movflags','+faststart','-tag:v','avc1',str(path)],stdin=sp.PIPE)


def checks():
    stages = {s['id']:s['cases'] for s in json.loads((ROOT/'results.json').read_text(encoding='utf8'))['stages']}
    for n,k,key,passed,sec in SCENES:
        case = stages[n][k]
        assert (case['key'],case['passed']) == (key,passed)
        moves = list(shots(n,k,sec,case['frames']))
        assert sum(copies for t,copies,cam in moves) == sec*FPS
        assert moves[0][0] == 0 and moves[-1][0] == 1
        assert all(a[0] < b[0] for a,b in zip(moves,moves[1:]))
    for n,i,j in ((19,10,11),(20,3,2),(21,0,1)):
        for axis in ('p','v'):
            assert stages[n][i]['frames'][0][axis] == stages[n][j]['frames'][0][axis]
    for k in (10,11):
        assert all(p[2]==0. for p in stages[19][k]['frames'][0]['p'])
    return stages


def render():
    stages = checks()
    total = 0
    errors = []
    with sync_playwright() as pw, TemporaryDirectory(dir=ROOT) as folder:
        target = Path(folder)/OUTPUT.name
        chrome = Path(os.environ.get('CHROME_BIN', 'C:/Program Files/Google/Chrome/Application/chrome.exe'))
        browser = pw.chromium.launch(executable_path=str(chrome) if chrome.is_file() else None, headless=True)
        page = browser.new_page(viewport={'width':WIDTH,'height':HEIGHT},device_scale_factor=2)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
        page.on('request',lambda r:errors.append(r.url) if r.url.startswith(('http:','https:')) else None)
        page.goto(APP.as_uri())
        page.wait_for_function('!!window.volume')
        page.evaluate('document.fonts.ready.then(()=>volume.play(false))')
        # Give the existing telemetry panel room to show all rows without scrolling.
        page.add_style_tag(content='*{transition:none!important} aside{height:355px} #graph{height:68px} section{padding-block:6px}')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        pipe = encoder(target)
        try:
            for n,k,key,passed,sec in SCENES:
                case = stages[n][k]
                page.evaluate('([n,k])=>{volume.select(n,k);volume.play(false)}',[n,k])
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
                assert page.evaluate("document.querySelector('#frame').getBoundingClientRect().bottom<=document.querySelector('footer').getBoundingClientRect().top")
                for t,copies,cam in shots(n,k,sec,case['frames']):
                    page.evaluate('([t,...cam])=>{volume.seek(t);volume.camera(...cam)}',[t,*cam])
                    frame = page.screenshot(type='jpeg',quality=94)
                    pipe.stdin.write(frame*copies)
                    total += copies
                state = page.evaluate('volume.state()')
                assert (state['stage'],state['caseIndex'],state['fraction']) == (n,k,1)
                assert not state['playing'] and state['value'] == case['frames'][-1]['value']
                assert not errors,errors
                print('SW'+str(n),case['label'],total/FPS,'s elapsed',flush=True)
        finally:
            pipe.stdin.close()
            rc=pipe.wait()
            browser.close()
        assert rc == 0 and total == FPS*sum(s[-1] for s in SCENES)
        sp.run(['ffmpeg','-xerror','-v','error','-i',str(target),'-f','null','-'],check=True)
        data = target.read_bytes()
        assert 0 < data.index(b'moov') < data.index(b'mdat')
        target.replace(OUTPUT)
        print(OUTPUT.name,total/FPS,'s',len(data),'bytes')


if __name__ == '__main__':
    render()
