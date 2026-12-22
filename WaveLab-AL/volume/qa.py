"""Exercise the offline SW17–21 viewer with Chromium via Python Playwright."""
import csv
import json
import math
import os
from pathlib import Path
import re

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
APP = ROOT/'LUNA60-Volume.html'
RESULTS = ROOT/'results.json'


def browser(pw):
    chrome = Path(os.environ.get('CHROME_BIN','C:/Program Files/Google/Chrome/Application/chrome.exe'))
    return pw.chromium.launch(executable_path=str(chrome) if chrome.is_file() else None,
                              headless=True, args=['--disable-background-timer-throttling'])


def watch(page):
    errors = []
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('console',lambda m: errors.append(m.text) if m.type=='error' else None)
    page.on('request',lambda r: errors.append(r.url) if r.url.startswith(('http:','https:')) else None)
    page.set_default_timeout(12000)
    return errors


def state(page):
    return page.evaluate('window.volume.state()')


def ready(page):
    page.wait_for_function('!!window.volume')
    page.evaluate('document.fonts.ready.then(()=>volume.play(false))')
    assert (state(page)['stage'],state(page)['caseIndex'])==(19,11)


def clean(page,errors):
    assert not errors,errors
    assert not re.search(r'NaN|undefined|Infinity',page.inner_text('body'))
    overshoot=page.evaluate('document.documentElement.scrollWidth-innerWidth')
    assert overshoot<=2,(page.viewport_size,overshoot)
    for selector in ('#sky','#graph'):
        assert page.locator(selector).is_visible(),selector
        assert page.locator(selector).evaluate('el=>el.width>0&&el.height>0')


def replay(page,stages,errors):
    """Check time lookup against recorded samples, including nonuniform SW21 times."""
    count=0
    for stage in stages:
        n=stage['id']
        for k,c in enumerate(stage['cases']):
            frames=c['frames']
            chosen=[frames[0],frames[len(frames)//2],frames[-1]]
            fractions=[f['t']/frames[-1]['t'] for f in chosen]
            states=page.evaluate("""([n,k,fractions])=>{
                volume.select(n,k);volume.play(false)
                return fractions.map(t=>{volume.seek(t);return volume.state()})
            }""",[n,k,fractions])
            for snapshot,f,t in zip(states,chosen,fractions):
                assert (snapshot['stage'],snapshot['caseIndex'])==(n,k)
                assert not snapshot['playing'] and snapshot['fraction']==t
                assert math.isclose(snapshot['value'],f['value'],abs_tol=1.e-7),(n,k,t,snapshot,f['value'])
            end=states[-1]
            assert end['guide']==frames[-1].get('guide',-1),(n,k,end)
            assert end['count']==sum(frames[-1]['alive'])
            assert end['links']==len(frames[-1]['links'])
            assert page.text_content('#reason')==c['reason']
            assert page.text_content('#verdict')==('最終 成功' if c['passed'] else '最終 失敗')
            assert page.locator('#member option').count()==len(frames[-1]['p'])
            assert page.locator('#case').input_value()==str(k)
            assert page.locator('#case option').count()==len(stage['cases'])
            clean(page,errors)
            count+=1
    return count


def crosscheck_csv(page,case,errors):
    page.click('#info')
    page.locator('#details').wait_for(state='visible')
    clean(page,errors)
    with page.expect_download() as export:
        page.click('#save')
    with export.value.path().open(encoding='utf-8-sig',newline='') as f:
        rows=csv.DictReader(f)
        for frame in case['frames']:
            for i,xyz in enumerate(frame['p']):
                row=next(rows)
                assert float(row['seconds'])==frame['t'] and int(row['node'])==i+1
                assert [float(row[k]) for k in ('x_m','y_m','z_m')]==xyz
                assert int(row['alive'])==int(frame['alive'][i])
                assert float(row['value'])==frame['value']
                assert [float(row['v'+a+'_mm_s']) for a in 'xyz']==frame['v'][i]
                assert [float(row['f'+a+'_nN']) for a in 'xyz']==frame['force'][i]
                adjacent=sorted(1+(b if i==a else a) for a,b in frame['links'] if i in (a,b))
                assert list(map(int,row['neighbors'].split()))==adjacent
        assert next(rows,None) is None
    page.keyboard.press('Escape')
    page.locator('#details').wait_for(state='hidden')


def controls(page,stages,touch,errors):
    def press(selector):
        loc=page.locator(selector)
        if touch:
            loc.tap()
        else:
            loc.click()

    for stage in stages:
        n=stage['id']
        press(f'#stage [data-id="{n}"]')
        assert state(page)['stage']==n
        page.locator('#case').select_option('1')
        assert state(page)['caseIndex']==1
        clean(page,errors)
    for t,live,guide in [(3599,10,8),(3600,9,-1),(3900,9,9)]:
        page.evaluate('t=>volume.seek(t/50400)',t)
        snapshot=state(page)
        assert (snapshot['count'],snapshot['guide'])==(live,guide),snapshot
    page.select_option('#member','8')
    assert state(page)['member']==8
    page.select_option('#member','9')
    assert state(page)['member']==9
    for key in ('#link','#depth','#arrow','#path'):
        previous=page.get_attribute(key,'aria-pressed')
        press(key)
        assert page.get_attribute(key,'aria-pressed')!=previous
        press(key)
    page.evaluate('volume.seek(.5)')
    press('#side')
    assert state(page)['tilt']==0
    side=page.locator('#sky').screenshot()
    press('#top')
    assert state(page)['tilt']==90
    assert page.locator('#sky').screenshot()!=side
    press('#home')
    page.evaluate('volume.camera(-37,28,1.05)')
    if not touch:
        sky=page.locator('#sky')
        sky.scroll_into_view_if_needed()
        box=sky.bounding_box()
        assert box['width']>200 and box['height']>100,box
        x,y=box['x']+.45*box['width'],box['y']+.45*box['height']
        previous=state(page)
        page.mouse.move(x,y)
        page.mouse.down()
        page.mouse.move(x+48,y+17,steps=4)
        page.mouse.up()
        assert state(page)['yaw']!=previous['yaw']
        page.mouse.wheel(0,-140)
        page.wait_for_function('z=>volume.state().zoom>z',arg=previous['zoom'])
    page.locator('#seek').press('End')
    assert state(page)['fraction']==1
    page.locator('#seek').press('Home')
    assert state(page)['fraction']==0
    press('#play')
    page.wait_for_function('volume.state().playing&&volume.state().fraction>0')
    press('#play')
    assert not state(page)['playing']
    press('#graph')
    assert .2<state(page)['fraction']<.8,state(page)
    press('#reset')
    page.evaluate('volume.play(false)')
    assert state(page)['fraction']<.05
    clean(page,errors)
    crosscheck_csv(page,stages[-1]['cases'][1],errors)
    clean(page,errors)


def main():
    stages=json.loads(RESULTS.read_text(encoding='utf8'))['stages']
    assert [s['id'] for s in stages]==list(range(17,22))
    with sync_playwright() as pw:
        b=browser(pw)
        try:
            for w,h,touch in [(1280,800,False),(390,844,True),(320,640,True),(844,390,True)]:
                page=b.new_page(viewport={'width':w,'height':h},has_touch=touch,is_mobile=touch)
                errors=watch(page)
                page.goto(APP.as_uri())
                ready(page)
                count=replay(page,stages,errors)
                controls(page,stages,touch,errors)
                page.close()
                print(f'PASS {w}x{h}: {count} SW17-21 cases, camera, timeline and XYZ CSV',flush=True)
        finally:
            b.close()


if __name__=='__main__':
    main()
