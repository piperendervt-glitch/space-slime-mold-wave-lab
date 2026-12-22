"""Exercise the integrated player without external network requests."""
from qa import ROOT,browser,sync_playwright,watch,state,ready
import sys
with sync_playwright() as pw:
    b=browser(pw)
    try:
        for width,height in [(1300,800),(390,844)]:
            page=b.new_page(viewport=dict(width=width,height=height))
            errors=watch(page)
            page.goto((ROOT.parents[1]/'WaveLab-Studio'/'LUNA60-Studio.html').as_uri())
            page.click('#presetOpen')
            page.click('#prNursery')
            frame=page.locator('#prSunModal iframe').element_handle().content_frame()
            ready(frame)
            frame.evaluate('window.nursery.select(26,2);window.nursery.seek(.62)')
            assert state(frame)['stage']==26
            if '--preview' in sys.argv:
                page.screenshot(path=str(ROOT.parents[1]/'WaveLab-Studio/checks'/f'nursery-{width}.png'))
            frame.evaluate('window.nursery.select(32,2);window.nursery.seek(1)')
            assert state(frame)['stage']==32
            assert 2689000 < state(frame)['value'] < 2691000
            page.click('#prSunModal>button')
            page.wait_for_selector('#prSunModal',state='detached')
            assert page.locator('#flightDialog').is_visible()
            page.click('#sfClose')
            assert not errors,errors
            page.close()
            print('PASS nursery in Studio at',width)
    finally:
        b.close()
