"""Exercise the detachable palette, the existing sculptor, and Studio offline."""
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import os
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parent
APP=ROOT/'LUNA60-Arena.html'
STUDIO=ROOT.parents[1]/'WaveLab-Studio/LUNA60-Studio.html'
CHROME=Path(os.environ.get('CHROME_BIN','C:/Program Files/Google/Chrome/Application/chrome.exe'))

def watch(p, errors):
    p.set_default_timeout(13000)
    p.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('request',lambda r:errors.append(r.url) if r.url.startswith(('http:','https:')) else None)

def popout(p,errors):
    with p.expect_popup() as new:
        p.click('#deck .pop')
    q=new.value
    watch(q,errors)
    q.click('[data-n="5"]')
    assert p.evaluate('arena.state().batch')==5
    # Chrome does not allow the Playwright mouse to drag between native OS
    # windows. Send the same drag payload from the real detached document.
    ok=q.evaluate("""()=>{
      const dt=new DataTransfer(),drag=(element,k,x,y)=>element.dispatchEvent(new DragEvent(k,
        {dataTransfer:dt,clientX:x,clientY:y,cancelable:true,bubbles:true}));
      const card=document.querySelector('[data-kind="2"]'),c=opener.document.querySelector('canvas');
      drag(card,'dragstart',25,240);
      const accepted=!drag(c,'dragover',560,472);
      drag(c,'drop',560,472);
      drag(card,'dragend',560,472);
      return accepted;
    }""")
    assert ok and p.evaluate('arena.state().board.units.every(u=>u.kind===2) && arena.state().board.units.length===5')
    q.click('.pop')
    p.wait_for_selector('#deck')
    p.click('#deck [data-n="1"]')
    assert p.evaluate('arena.state().batch')==1

def sculpt(p):
    p.click('#menu')
    p.click('#sculptOpen')
    sub=p.locator('#sculpt iframe').element_handle().content_frame()
    sub.wait_for_function('window.clay&&!!clay.state().result')
    sub.click('#plate')
    sub.click('[data-seed=blaze]')
    sub.wait_for_function('clay.state().mode==="plate"&&!clay.state().busy')
    mask=sub.evaluate('clay.state().data.h')
    p.click('#take')
    assert p.evaluate('arena.state().tree.at(-1).h')==mask
    p.click('#apply')
    p.mouse.click(760,479)
    assert p.evaluate('arena.state().board.units.at(-1).h')==mask
    print('Sculpt transfer OK',flush=True)

def portability(p):
    p.click('#menu')
    p.click('#skills')
    p.click('[data-skill=studio]')
    p.click('#fork')
    p.fill('#skillname','親の形を残す <x>')
    p.click('[data-lock="2"]')
    p.click('#keep')
    assert p.locator('[data-skill="user2"] x').count()==0
    with TemporaryDirectory() as d:
        with p.expect_download() as ex:
            p.click('#export')
        path=Path(d)/'tree.json'
        ex.value.save_as(path)
        data=json.loads(path.read_text(encoding='utf-8'))
        assert data['tree'][-1]['parent']=='studio' and len(data['tree'])==2
        p.click('#apply')
        assert p.evaluate('arena.state().board.units.find(o=>o.id===arena.state().board.selected).locks')==2
        p.reload()
        p.click('[data-level="3"]')
        p.click('.liblink')
        assert p.evaluate('arena.state().tree')==data['tree']
        with p.expect_file_chooser() as choose:
            p.click('#import')
        choose.value.set_files(path)
        p.wait_for_function('arena.state().tree.length===4')
        assert p.evaluate('arena.state().tree.at(-1).parent')=='studio'
        data['tree'][-1]['h'][8]=3.5
        path.write_text(json.dumps(data),encoding='utf-8')
        with p.expect_file_chooser() as choose:
            p.click('#import')
        choose.value.set_files(path)
        p.wait_for_function("document.querySelector('.storage').textContent.includes('読込失敗')")
        assert p.evaluate('arena.state().tree.length')==4
    print('JSON export, restore and malformed input OK',flush=True)

def main():
    errors=[]
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=str(CHROME) if CHROME.exists() else None,
                             args=['--enable-unsafe-swiftshader','--disable-background-timer-throttling'])
        p=b.new_page(viewport=dict(width=1280,height=790))
        watch(p,errors)
        p.goto(APP.as_uri())
        p.click('[data-level="1"]')
        popout(p,errors)
        print('Palette popout OK',flush=True)
        sculpt(p)
        portability(p)
        p.close()
        for w in [1280,390]:
            p=b.new_page(viewport=dict(width=w,height=850))
            watch(p,errors)
            p.goto(STUDIO.as_uri())
            if w==1280:
                p.click('#arenaOpen')
            else:
                p.click('#presetOpen')
                p.click('#prArena')
            f=p.locator('#prSunModal iframe').element_handle().content_frame()
            f.click('#evoStart')
            assert '四角錐' in f.inner_text('#evName') and '全10周を維持' in f.inner_text('#evOutcome')
            f.click('#evBack')
            f.click('#navStart')
            f.select_option('#nvExample','0')
            assert '615' in f.inner_text('#nvSeed') and '4.87 mm' in f.inner_text('#nvTable')
            f.click('#nvBack')
            f.click('#loomStart')
            f.click('[data-shape="triangle"]')
            f.click('[data-align="upright"]')
            assert '90.0°' in f.inner_text('#lmAttitude')
            f.click('#lmPlay')
            f.wait_for_selector('#lmScrub:visible')
            f.click('#lmStop')
            f.click('#lmQueueAdd')
            f.click('#lmTrials')
            f.click('#ltTrain')
            f.wait_for_selector('#ltCards .ltReport b', timeout=35000)
            f.click('#ltEarth')
            f.wait_for_selector('#lfOrbit')
            f.locator('#lfScrub').press('End')
            f.wait_for_function("document.querySelector('#lfOrbit').dataset.frame==='1440'")
            f.click('#lfBack')
            f.click('#ltBack')
            f.click('#lmExit')
            f.click('#stringsStart')
            f.select_option('#sStrands', '64')
            f.select_option('#sCount', '101')
            assert '6,464 体' in f.locator('#strN').inner_text()
            f.click('#strDrift')
            f.locator('#strTime').press('End')
            assert f.locator('#strNow').inner_text() == '100.0%'
            f.click('#senseBack')
            f.click('[data-level="2"]')
            f.click('[data-kind="1"]')
            f.locator('#space').click(position=dict(x=w//2,y=430))
            f.wait_for_function('arena.state().board.units.length===1')
            f.click('#menu')
            f.click('#skills')
            f.click('[data-skill=base2]')
            f.click('#apply')
            assert f.evaluate('arena.state().board.units[0].result.passed')
            p.click('#prSunModal>button')
            assert p.is_visible('#flightDialog')
            p.close()
            print(w,'Studio integration OK',flush=True)
        b.close()
    assert not errors,errors

if __name__=='__main__':
    main()
