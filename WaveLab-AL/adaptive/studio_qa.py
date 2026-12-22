"""Launch compressed SW37–44 replays from the Studio and read their end states."""
import json
from qa import ROOT, RESULTS, browser, ready, watch, clean, sync_playwright
APP=ROOT.parents[1]/'WaveLab-Studio'/'LUNA60-Studio.html'

def main():
    stages=json.loads(RESULTS.read_bytes())['stages']
    with sync_playwright() as pw:
        b=browser(pw)
        for width,height in [(1280,800),(390,844)]:
            page=b.new_page(viewport=dict(width=width,height=height))
            errors=watch(page)
            page.goto(APP.as_uri())
            page.click('#presetOpen')
            page.click('#prAdaptive')
            frame=page.locator('#prSunModal iframe').element_handle().content_frame()
            ready(frame)
            for stage in stages:
                k=len(stage['cases'])-1
                actual=frame.evaluate('([id,k])=>{adaptive.select(id,k);adaptive.seek(1);return adaptive.state()}',[stage['id'],k])
                assert actual['value']==stage['cases'][k]['frames'][-1]['value']
                assert actual['stage']==stage['id'] and actual['caseIndex']==k
            frame.evaluate('adaptive.select(37,2);adaptive.seek(1)')
            frame.click('#radio')
            assert frame.locator('#rx tbody tr').count()>0
            frame.click('#close')
            page.click('#prSunModal>button')
            assert page.locator('#flightDialog').is_visible() and not errors,errors
            page.close()
            print('SW37–44 through Studio OK',width)
        b.close()

if __name__=='__main__':main()
