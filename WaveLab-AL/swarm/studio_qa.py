"""Open offline Studio, try three failures, change carrier, inspect a star orbit."""
from qa import ROOT,browser,watch,ready,state,sync_playwright

def main():
    with sync_playwright() as pw:
        b=browser(pw)
        try:
            for w,h in [(1320,800),(390,844),(320,640)]:
                page=b.new_page(viewport=dict(width=w,height=h))
                page.set_default_timeout(15000)
                errors=watch(page)
                page.goto((ROOT.parents[1]/'WaveLab-Studio'/'LUNA60-Studio.html').as_uri())
                page.click('#presetOpen')
                page.click('#prSwarm')
                f=page.locator('#prSunModal iframe').element_handle().content_frame()
                ready(f)
                assert state(f)['stage']==5 and state(f)['caseIndex']==2
                f.click('#interact')
                for i in [2,6,10]:
                    f.locator('#nodes button').nth(i).click()
                assert state(f)['largest']==9 and state(f)['count']==9
                f.locator('#modes button').nth(1).click()
                assert state(f)['largest']==3
                f.click('#leave')
                f.evaluate('swarm.select(10,2);swarm.global(true);swarm.seek(1)')
                assert state(f)['count']==9 and state(f)['global']
                assert f.evaluate('document.documentElement.scrollWidth-innerWidth')<=2
                page.click('#prSunModal>button')
                page.wait_for_selector('#prSunModal',state='detached')
                assert page.locator('#flightDialog').is_visible()
                page.click('#sfClose')
                assert not errors,errors
                page.close()
                print('PASS SW Studio',w)
        finally:
            b.close()

if __name__=='__main__':main()
