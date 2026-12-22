"""Offline regression of live multi-lap propagation and the optical inspector."""
import csv
import math
import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from qa_voyage import APP, CHROME, Checks, sync_playwright


def exercise(p, width, mobile):
    c=Checks(p,mobile)
    click,read,select=c.click,c.read,p.select_option
    def shot(label):
        out=os.environ.get('LOOM_QA_OUTPUT')
        if out:
            p.wait_for_timeout(210)
            p.screenshot(path=Path(out)/f'continuation-{width}-{label}.jpg',quality=90)

    def at_lap(n):
        p.wait_for_function('n=>arena.voyage.state().data?.lap===n',arg=n,timeout=30000)

    def inspect():
        click('#odWhy')
        click('#beamDetail')
        p.wait_for_selector('#wiAngle')
        c.fits()
        p.locator('[data-wi="transparent"]').scroll_into_view_if_needed()
        def info():
            return p.locator('.wiSpace').evaluate('el=>({...el.dataset})')
        def wait_angle(a):
            p.wait_for_function("a=>Number(document.querySelector('.wiSpace').dataset.angle)===a",arg=a)
        def force():
            return [float(x) for x in info()['force'].split(',')]
        assert info()['transparent']=='true'
        click('button[data-angle="0"]')
        wait_angle(0)
        front=force()
        assert front[2]>0
        shot('wave')
        click('[data-wi="transparent"]')
        assert info()['transparent']=='false' and force()==front
        shot('opaque')
        click('[data-wi="transparent"]')
        click('[data-wi="section"]')
        assert info()['section']=='true'
        shot('section')
        p.locator('.wiSlice input').press('ArrowRight')
        assert force()==front
        for a in (90,180,270):
            click(f'button[data-angle="{a}"]')
            wait_angle(a)
            assert float(info()['angle'])==a
            if a==180:
                assert force()[2]<0
                shot('reverse')
            else:
                assert float(info()['hit'])==0 and max(map(abs,force()))==0
        p.locator('#wiAngle').press('End')
        wait_angle(360)
        assert float(info()['angle'])==360 and force()==front
        p.fill('#wiDegrees','327.4')
        p.locator('#wiDegrees').press('Tab')
        wait_angle(327.4)
        assert abs(float(info()['angle'])-327.4)<1e-6
        assert force()!=front
        shot('oblique')
        click('[data-wi="section"]')
        click('[data-wi="sweep"]')
        p.wait_for_function("document.querySelector('.wiSpace').dataset.angle!='327.4'")
        click('[data-wi="sweep"]')
        click('[data-wi="initial"]')
        click('#waveBack')
        click('#x')

    p.goto(APP.as_uri())
    click('#earthRoute')
    c.fits()
    assert p.input_value('#odLaps')==''
    click('[data-laps="10"]')
    p.fill('#odLaps','6.5')
    assert p.is_disabled('#launch')
    p.fill('#odLaps','6')
    shot('setup')
    click('#launch')
    p.wait_for_selector('#odSky')
    assert read('v.data.lap===1 && v.opts.laps===6')
    p.locator('#odSeek').press('End')
    assert abs(read('v.data.rows.at(-1).units[0].error')-18298.6)<.1
    endpoint=read('v.data.rows.at(-1).units')
    click('#odNext')
    at_lap(2)
    p.locator('#odSeek').press('Home')
    assert read('v.data.rows[0].units')==endpoint
    assert read('v.data.rows[0].t>5730 && !v.playing')
    click('#odLocal')
    select('#odSelect','1')
    select('#odRate','128')
    click('#odPlay')
    p.wait_for_function("()=>{let v=arena.voyage.state();return v.data.lap===6 && !v.playing && v.pos===720}",timeout=65000)
    assert read('v.focus===1 && v.mode==="swarm" && v.cached===3 && v.history===6')
    assert read('v.data.cumulative[0].firstExit>4*v.data.period')
    assert not read('v.data.cumulative[0].passed')
    click('#odGlobe')
    shot('orbit')
    click('#odLap')
    c.fits()
    assert p.locator('[data-review-lap]').count()==3
    shot('history')
    click('[data-review-lap="5"]')
    p.locator('#odSeek').press('End')
    assert read('v.data.lap===5 && !v.playing')
    click('#odLap')
    click('[data-laps="0"]')
    click('#odApply')
    p.wait_for_function("arena.voyage.state().data.lap>=7",timeout=30000)
    p.locator('#odSeek').press('End')
    assert read('!v.playing && !v.opts.laps && v.data.lap>=7')
    click('#odReport')
    lap=read('v.data.lap')
    with p.expect_download() as event:
        click('#odCSV')
    with event.value.path().open(encoding='utf8',newline='') as handle:
        rows=list(csv.DictReader(handle))
    assert all(int(row['lap'])==lap for row in rows)
    assert math.isclose(float(rows[-1]['time_s']),read('v.data.period*v.data.lap'))
    click('#x')
    before=read('[v.data.lap,v.pos,v.focus,v.data.summary,v.passengers[1].h]')
    inspect()
    assert read('[v.data.lap,v.pos,v.focus,v.data.summary,v.passengers[1].h]')==before
    click('#odSetup')
    click('[data-planet="sun"]')
    click('[data-check="beam"][value="true"]')
    click('[data-laps="1"]')
    click('#launch')
    p.wait_for_selector('#odSky')
    p.locator('#odSeek').press('End')
    assert read('v.data.world==="sun" && v.data.lap===1 && v.opts.beam && v.earlier.length>0')
    last=read('v.data.rows.at(-1).units')
    click('#odNext')
    at_lap(2)
    p.locator('#odSeek').press('Home')
    assert read('v.opts.laps===2 && v.data.rows[0].units')==last
    assert read('v.earlier[0].id===v.passengers[0].id')
    click('#odExit')
    p.wait_for_selector('#earthRoute')


def stress(browser):
    """Optional long run. Exercise both buffers past their retention limits."""
    p=browser.new_page(offline=True,viewport={'width':960,'height':680})
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    c=Checks(p,False)
    p.goto(APP.as_uri())
    c.click('#earthRoute')
    p.fill('#odLaps','130')
    c.click('#launch')
    p.select_option('#odRate','128')
    p.wait_for_function("()=>{let v=arena.voyage.state();return v.data.lap===130 && !v.playing && v.pos===720}",timeout=240000)
    assert c.read('v.cached===3 && v.history===128')
    assert c.read('Math.abs(v.data.cumulative[0].firstExit-27783.1581)<.01')
    assert c.read('v.data.cumulative[0].max>=283000 && !v.data.cumulative[0].passed')
    c.click('#odLap')
    assert '第3〜130周' in c.text('.odHistory')
    assert p.locator('[data-review-lap]').all_text_contents()==['第128周','第129周','第130周']
    c.click('[data-review-lap="128"]')
    assert c.read('v.data.lap===128 && !v.playing')
    p.locator('#odSeek').press('End')
    final=c.read('v.data.rows.at(-1).units')
    c.click('#odNext')
    p.wait_for_function("arena.voyage.state().data.lap===129")
    assert c.read('v.data.rows[0].units')==final
    c.click('#odExit')
    assert not errors,errors
    p.close()
    print('PASS 130 laps, replay cache, bounded history, first exit',flush=True)


if __name__=='__main__':
    with sync_playwright() as pw, TemporaryDirectory() as tmp:
        b=pw.chromium.launch(executable_path=str(CHROME) if CHROME.is_file() else None,
                             args=['--enable-unsafe-swiftshader'],downloads_path=tmp)
        try:
            if '--stress' in sys.argv:
                stress(b)
            for width,height in [(1440,900),(390,844),(320,640)]:
                mobile=width<850
                p=b.new_page(offline=True,viewport={'width':width,'height':height},is_mobile=mobile,has_touch=mobile)
                p.set_default_timeout(14000)
                errors=[]
                p.on('pageerror',lambda e:errors.append(str(e)))
                p.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
                p.on('request',lambda r:errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
                try:
                    exercise(p,width,mobile)
                finally:
                    p.close()
                    assert not errors,errors
                print('PASS',width,'multi-lap, exit, resume, CSV, inspector angles, Sun with beam',flush=True)
        finally:
            b.close()
