"""Open the offline viewer from the combined Studio, then return to the paused game."""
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
            page.click('#prSunlight')
            frame=page.locator('#prSunModal iframe').element_handle().content_frame()
            ready(frame)
            frame.evaluate('window.sunLab.select(14,6);window.sunLab.seek(1)')
            assert state(frame)['stage']==14 and '離脱' in frame.inner_text('#result')
            assert '207' in frame.inner_text('#distance')
            if '--preview' in sys.argv:
                import tempfile
                page.screenshot(path=str(ROOT.__class__(tempfile.gettempdir())/('solar-studio-'+str(width)+'.png')))
            page.click('#prSunModal>button')
            page.wait_for_selector('#prSunModal',state='detached')
            assert page.locator('#flightDialog').is_visible()
            page.click('#sfClose')
            assert not errors,errors
            page.close()
            print('PASS embedded Studio at',width)
    finally:
        b.close()
