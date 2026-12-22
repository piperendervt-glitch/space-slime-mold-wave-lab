"""Smoke-test the embedded, offline copy independently from standalone QA."""
from qa import ROOT,browser,watch,ready,state,sync_playwright,clean

def main():
    with sync_playwright() as pw:
        b=browser(pw)
        try:
            for w,h in [(1320,800),(390,844),(320,640)]:
                page=b.new_page(viewport=dict(width=w,height=h))
                errors=watch(page)
                page.goto((ROOT.parents[1]/'WaveLab-Studio'/'LUNA60-Studio.html').as_uri())
                page.click('#presetOpen')
                page.click('#prFormation')
                f=page.locator('#prSunModal iframe').element_handle().content_frame()
                ready(f)
                assert state(f)['stage']==11 and state(f)['caseIndex']==2
                f.click('#stage [data-id="17"]')
                f.click('#global')
                f.evaluate('formation.seek(1)')
                assert state(f)['global'] and 132.5<state(f)['value']<132.6
                f.evaluate('formation.select(24,1);formation.view("local");formation.seek(1)')
                assert state(f)['count']==11 and 98<state(f)['value']<99
                f.evaluate('formation.select(25,2);formation.seek(1)')
                assert state(f)['value']>16000
                clean(f,errors)
                page.click('#prSunModal>button')
                page.wait_for_selector('#prSunModal',state='detached')
                assert page.locator('#flightDialog').is_visible()
                page.click('#sfClose')
                assert not errors,errors
                page.close()
                print('PASS formation Studio',w)
        finally:
            b.close()

if __name__=='__main__':main()
