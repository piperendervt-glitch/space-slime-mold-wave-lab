"""Drive the offline editor, including direct canvas picks and real file downloads."""
import csv
import json
import math
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright

APP = Path(__file__).resolve().with_name('LUNA60-Arena.html')
CHROME = Path(os.environ.get('CHROME_BIN', 'C:/Program Files/Google/Chrome/Application/chrome.exe'))


def exercise(p, mobile):
    def click(selector):
        item = p.locator(selector)
        item.tap() if mobile else item.click()

    def command(attribute, value):
        click(f'[data-{attribute}="{value}"]')

    def state():
        return p.locator('#loomCanvas').evaluate('c=>c.snapshot()')

    def point(pos):
        return p.locator('#loomCanvas').evaluate("""(c,q)=>{
          const [left,top]=c.project(q),b=c.getBoundingClientRect()
          return [b.left+left,b.top+top]
        }""", pos)

    def pick(pos):
        if mobile:
            p.touchscreen.tap(*point(pos))
        else:
            p.mouse.click(*point(pos))

    def size(n, m):
        s = state()
        assert (len(s['points']),len(s['edges'])) == (n,m), s

    def contained():
        assert p.locator('#lm').evaluate('el=>el.scrollWidth<=el.clientWidth+1')
        assert p.locator('#lmStage').bounding_box()['height'] >= 200
        assert p.locator('#lm aside').evaluate('el=>el.scrollWidth<=el.clientWidth+1')

    def playback():
        click('#lmPlay')
        p.wait_for_selector('#lmScrub:visible')
        p.select_option('#lmSpeed','4')
        p.locator('#lmScrub').press('End')
        assert state()['index'] == 120
        assert not p.is_visible('#lmTools')
        contained()

    click('#loomStart')
    size(8,12)
    contained()
    for k,n,m in [('triangle',3,3),('ring',24,24),('square',4,4),('line',7,6)]:
        command('shape',k)
        size(n,m)
    command('align','flat')
    playback()
    assert max(state()['frame']['tensions']) == 0
    click('#lmStop')
    command('align','radial')
    playback()
    assert '337.9' in p.inner_text('#lmStats') or '338' in p.inner_text('#lmStats')
    with p.expect_download() as pending:
        click('#lmCsv')
    with pending.value.path().open(encoding='utf-8',newline='') as stream:
        data = list(csv.DictReader(stream))
        assert len(data) == 121*13
        assert max(float(z['tension_N'] or 0) for z in data) > 3.37e-4
    click('#lmStop')
    command('shape','blank')
    command('camera','xz')
    verts=[[-2,0,-2],[2,0,-2],[2,0,2],[-2,0,2]]
    for v in verts+[verts[0]]:
        pick(v)
    size(4,4)
    command('tool','link')
    pick(verts[0])
    pick(verts[2])
    size(4,5)
    command('tool','cut')
    pick([0,0,0])
    size(4,4)
    click('#lmUndo')
    size(4,5)
    click('#lmRedo')
    size(4,4)
    command('tool','move')
    pick([0,0,-2])
    size(5,5)
    if not mobile:
        p.mouse.move(*point([0,0,-2]))
        p.mouse.down()
        p.mouse.move(*point([0,0,-1]),steps=4)
        p.mouse.up()
        assert state()['points'][-1] == [0,0,-1]
    command('panel','nodes')
    for axis, val in zip('XYZ',[0,2,0]):
        p.fill('#lm'+axis,str(val))
    click('#lmPut')
    size(6,5)
    command('tool','link')
    command('camera','iso')
    pick([0,2,0])
    pick(verts[0])
    size(6,6)
    command('panel','angles')
    points=state()['points']
    p.fill('#lmTiltN','38')
    p.locator('#lmTiltN').press('Tab')
    rotated=state()
    assert rotated['angles']==[38,0,0]
    for i,j in rotated['edges']:
        assert abs(math.dist(points[i],points[j])-math.dist(rotated['points'][i],rotated['points'][j]))<1e-8
    click('#lmFile')
    with p.expect_download() as pending:
        click('#lmOut')
    design=pending.value.path().read_bytes()
    saved=json.loads(design)
    assert saved['points']==rotated['points']
    command('shape','triangle')
    click('#lmFile')
    source=p.locator('#lmInput')
    source.set_input_files({'name':'broken.json','mimeType':'application/json','buffer':b'{}'})
    p.wait_for_selector('#lmMsg:not(:empty)')
    size(3,3)
    source.set_input_files({'name':'ok.json','mimeType':'application/json','buffer':design})
    p.wait_for_selector('#lmLibrary', state='hidden')
    size(6,6)
    p.reload()
    click('#loomStart')
    assert state()['points']==saved['points']
    p.select_option('#lmWorld','sun')
    command('panel','setup')
    p.select_option('#lmUnit','100000')
    click('#lmForces')
    playback()
    assert '30.44' in p.inner_text('#lmStats')
    click('#lmStop')
    click('#lmExit')
    click('#stringsStart')
    click('#strDesign')
    size(176,160)
    assert '16 組' in p.inner_text('#lmStatus')
    playback()
    click('#lmStop')
    click('#lmExit')
    assert p.is_visible('#stringField')


def main():
    with sync_playwright() as pw, TemporaryDirectory() as scratch:
        browser=pw.chromium.launch(executable_path=str(CHROME) if CHROME.is_file() else None,
                                   args=['--enable-unsafe-swiftshader'],downloads_path=scratch)
        try:
            for width,height in [(1280,850),(390,844),(320,640),(844,390)]:
                mobile = width != 1280
                p = browser.new_page(viewport=dict(width=width,height=height),has_touch=mobile,
                                     is_mobile=mobile,offline=True,device_scale_factor=2 if mobile else 1)
                p.set_default_timeout(9500)
                errors=[]
                p.on('pageerror',lambda e:errors.append(str(e)))
                p.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
                p.on('request',lambda r:errors.append(r.url) if r.url.startswith(('http:','https:')) else None)
                try:
                    p.goto(APP.as_uri())
                    exercise(p,mobile)
                finally:
                    p.close()
                    assert not errors,errors
                print('PASS',width,height,'shape editor, 3D edits, attitude, replay, export, restoration, array transfer')
        finally:
            browser.close()


if __name__=='__main__':
    main()
