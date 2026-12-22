"""Play the actual seven challenges with browser pointer input, then check the history and host."""
from pathlib import Path
import os, math, json
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parent
HOST=ROOT.parents[1]/'WaveLab-Studio'/'LUNA60-Studio.html'
APP=ROOT/'LUNA60-Clay.html'

def ready(page):
    page.wait_for_function('window.clay && !clay.state().busy && !!clay.state().result')

def aim(page,xyz):
    return page.evaluate('q=>clay.project(q)',xyz)

def swipe(page,a,b,steps=14):
    page.mouse.move(a['x'],a['y'])
    page.mouse.down()
    page.mouse.move(b['x'],b['y'],steps=steps)
    page.mouse.up()
    ready(page)

def grab(page,index,right,up,above=False):
    a=page.evaluate('k=>clay.project(clay.state().data.p[k])',index)
    scale=aim(page,[1,0,0] if above else [math.cos(.43),math.sin(.43),0])['x']-aim(page,[0,0,0])['x']
    swipe(page,a,dict(x=a['x']+scale*right,y=a['y']-scale*up))

def draw(page,x):
    swipe(page,aim(page,[x,-2.5,0]),aim(page,[x,2.5,0]),20)

def setup(page,errors):
    page.set_default_timeout(16000)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    page.on('request',lambda r:errors.append(r.url) if r.url.startswith(('http:','https:')) else None)

def check_ui(page):
    assert page.evaluate("['body','#brush','#seeds','#foot','header','aside'].every(k=>{let el=document.querySelector(k);return el.scrollWidth-el.clientWidth<=2})")
    assert not any(x in page.inner_text('body') for x in ['NaN','undefined','Infinity'])
    assert page.locator('#scene').bounding_box()['height']>125

def challenges(p):
    for k in range(7):
        if k:p.click('#next')
        ready(p)
        assert p.evaluate('clay.state().id')==k
        assert not p.evaluate('clay.state().result.passed')
        if k==0:
            p.click('#pin')
            grab(p,7,-14,0)
            assert p.evaluate('clay.state().result.passed')
            p.click('#undo')
            ready(p)
            assert not p.evaluate('clay.state().result.passed')
            p.click('#redo')
            ready(p)
            p.click('#verify')
            ready(p)
            assert p.evaluate('clay.state().result.h')==30
            p.click('#play')
            p.wait_for_function('clay.state().frame>1')
            p.click('#start')
            assert p.evaluate('clay.state().frame')==0
        elif k==1:
            p.locator('#radius').press('Home')
            grab(p,7,0,4)
        elif k==3:
            p.click('#top')
            p.locator('#radius').evaluate("e=>{e.value=14;e.dispatchEvent(new Event('input'))}")
            grab(p,1,3,0,True)
            grab(p,2,-3,0,True)
        elif k==5:
            grab(p,26,-14,-4)
        else:
            draw(p,-.9375 if k==4 else .9375)
            if k==6:
                assert not p.evaluate('clay.state().result.passed')
                p.click('#layer')
                draw(p,.9375)
                assert min(p.evaluate('clay.state().result.series'))>=.15
        assert p.evaluate('clay.state().result.passed'),k+1
        assert p.is_visible('#next')
        check_ui(p)
    p.reload()
    ready(p)
    assert p.evaluate('clay.state().completed')==list(range(7))
    print('7 stages cleared with real pointer input, progress restored',flush=True)

def free(p):
    p.click('#swarm')
    p.click('[data-seed=scatter]')
    ready(p)
    assert not p.evaluate('clay.state().result.passed')
    p.click('#pin')
    p.click('#settings')
    p.select_option('#cfg_policy','sw43')
    p.click('#apply')
    ready(p)
    assert p.evaluate('clay.state().result.passed') and '条件差あり' in p.inner_text('#delta')
    p.click('#restore')
    ready(p)
    assert not p.evaluate('clay.state().result.passed')
    p.click('[data-seed=cube]')
    ready(p)
    p.click('[data-tool=add]')
    pt=aim(p,[7,0,0])
    p.mouse.click(**pt)
    ready(p)
    assert p.evaluate('clay.state().data.p.length')==9
    p.click('[data-tool=erase]')
    p.mouse.click(**pt)
    ready(p)
    assert p.evaluate('clay.state().data.p.length')==8
    p.locator('#seek').press('End')
    expected=p.evaluate('clay.state().result.frames[72].p')
    p.click('#bake')
    ready(p)
    assert p.evaluate('clay.state().data.p')==expected
    p.click('#historyOpen')
    with p.expect_download() as saved:p.click('#save')
    raw=saved.value.path().read_bytes()
    assert json.loads(raw)['data']['p']==expected
    p.click('#close')
    p.click('#variation')
    ready(p)
    assert p.evaluate('clay.state().data.p')!=expected
    p.click('#historyOpen')
    p.set_input_files('#loadFile',dict(name='test.json',mimeType='application/json',buffer=raw))
    p.wait_for_selector('#dialog',state='hidden')
    ready(p)
    assert p.evaluate('clay.state().data.p')==expected
    p.click('#plate')
    for name in ['blaze','wave','flat','random','lens','ring']:
        p.click('[data-seed='+name+']')
        ready(p)
        if name in ('blaze','wave','flat'):
            assert p.evaluate('clay.state().result.passed')==(name=='blaze')
    p.click('#mirror')
    assert p.get_attribute('#repeat','aria-pressed')=='false'
    p.click('#top')
    for tool in ['raise','lower','smooth','drag','flatten']:
        p.click('[data-tool='+tool+']')
        draw(p,1.6)
    check_ui(p)
    print('Free sculpt, comparison, import/export and replay OK',flush=True)

def main():
    with sync_playwright() as api:
        chrome=Path(os.environ.get('CHROME_BIN','C:/Program Files/Google/Chrome/Application/chrome.exe'))
        browser=api.chromium.launch(executable_path=str(chrome) if chrome.is_file() else None,headless=True,
                           args=['--enable-unsafe-swiftshader','--disable-background-timer-throttling'])
        errors=[]
        for w,h in [(1280,800),(390,900),(320,640),(844,390)]:
            p=browser.new_page(viewport=dict(width=w,height=h),has_touch=w<900,is_mobile=w<900)
            setup(p,errors)
            p.goto(APP.as_uri())
            ready(p)
            check_ui(p)
            if h>=800:challenges(p)
            if w==1280:free(p)
            else:
                p.tap('#plate')
                p.tap('[data-seed=blaze]')
                ready(p)
                check_ui(p)
            assert not errors,errors
            print(w,h,'OK',flush=True)
            p.close()
        for w,h in [(1280,800),(390,844)]:
            p=browser.new_page(viewport=dict(width=w,height=h))
            setup(p,errors)
            p.goto(HOST.as_uri())
            if w==1280:p.click('#clayOpen')
            else:
                p.click('#presetOpen')
                p.click('#prClay')
            f=p.locator('#prSunModal iframe').element_handle().content_frame()
            ready(f)
            check_ui(f)
            f.click('#plate')
            f.click('[data-seed=blaze]')
            ready(f)
            assert f.evaluate('clay.state().result.passed')
            p.click('#prSunModal>button')
            assert p.is_visible('#flightDialog') and not errors,errors
            p.close()
        browser.close()
    print('Clay embedded in Studio OK')

if __name__=='__main__':main()
