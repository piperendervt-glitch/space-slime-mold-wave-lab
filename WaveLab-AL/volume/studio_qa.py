"""Exercise all compressed study launchers from the offline Studio."""
import os, json
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parent
APP=ROOT.parents[1]/'WaveLab-Studio'/'LUNA60-Studio.html'

def main():
    with sync_playwright() as pw:
        chrome=Path(os.environ.get('CHROME_BIN','C:/Program Files/Google/Chrome/Application/chrome.exe'))
        b=pw.chromium.launch(executable_path=str(chrome) if chrome.is_file() else None,headless=True)
        try:
            for w,h in [(1380,820),(390,844),(320,640)]:
                page=b.new_page(viewport=dict(width=w,height=h))
                errors=[]
                page.on('pageerror',lambda e:errors.append(str(e)))
                page.on('request',lambda x:errors.append(x.url) if x.url.startswith(('http:','https:')) else None)
                page.set_default_timeout(15000)
                page.goto(APP.as_uri())
                page.click('#presetOpen')
                for name in ('Volume','Formation','Swarm'):
                    page.click('#pr'+name)
                    frame=page.locator('#prSunModal iframe').element_handle().content_frame()
                    frame.wait_for_function('!!window.'+name.lower())
                    if name=='Volume':
                        frame.evaluate('volume.play(false)')
                        assert frame.evaluate('document.documentElement.scrollWidth-innerWidth')<=2
                        for n,k in [(19,10),(19,11),(21,1)]:
                            state=frame.evaluate('([i,k])=>{volume.select(i,k);volume.seek(1);return volume.state()}',[n,k])
                            assert state['stage']==n and state['caseIndex']==k, state
                            if n==19:
                                assert state['value']<.04 if k==11 else state['value']>4.
                    page.click('#prSunModal>button')
                    page.wait_for_selector('#prSunModal',state='detached')
                    assert page.locator('#flightDialog').is_visible()
                page.click('#sfClose')
                assert not errors,errors
                page.close()
                print('PASS all three swarm studies in Studio',w,flush=True)
        finally:b.close()

if __name__=='__main__':main()
