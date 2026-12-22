"""Test streamed tether laps through actual UI, solver and browser workers."""
import os
from pathlib import Path
from qa_loom import CHROME, APP, sync_playwright


def exercise(browser, width, height):
    touch=width<=844
    page=browser.new_page(offline=True,viewport=dict(width=width,height=height),has_touch=touch,is_mobile=touch)
    page.set_default_timeout(16000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    click=page.tap if touch else page.click

    def snap(label):
        if os.getenv('LOOM_QA_OUTPUT'):
            page.screenshot(path=Path(os.environ['LOOM_QA_OUTPUT'])/f'fleet-{label}-{width}.jpg',quality=87)

    def wait_lap(n):
        page.wait_for_function("n=>+document.querySelector('#lfOrbit')?.dataset.lap===n", arg=n)
        assert page.evaluate("""() => [...document.querySelectorAll('.lfHeader,.lfLive,#lfMoments,.lfControls')]
             .every(el=>el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().right<=innerWidth+1)""")

    def frame(n):
        page.locator('#lfScrub').evaluate("""(e,n)=>{e.value=n;e.dispatchEvent(new Event('input'))}""", n)

    def turn_end():
        frame(1440)
        return page.inner_text('#lfTime'),page.inner_text('#lfLive').split('　')[0]

    page.goto(Path(os.getenv('LOOM_SERIES_APP',str(APP))).as_uri())
    click('#loomStart')
    for design in ('359','Trained'):
        click('#lmFile')
        page.set_input_files('#lmInput',APP.with_name('Tether-Star7-'+design+'.json'))
        page.wait_for_selector('#lmLibrary',state='hidden')
        click('#lmQueueAdd')
    click('#lmTrials')
    click('#ltEarth')
    wait_lap(1)
    page.select_option('#lfPick','1')
    page.select_option('#lfSpeed','4')
    before=page.evaluate("LoomJobs.state.designs.map(d=>d.results)")
    last=turn_end()
    assert '7.97 km' in last[1]
    click('#lfLaps')
    page.fill('#lfLapLimit','3')
    snap('prefs')
    click('#lfApplyLaps')
    wait_lap(2)
    click('#lfReset')
    assert page.input_value('#lfPick')=='1' and page.input_value('#lfSpeed')=='4'
    assert page.inner_text('#lfTime')==last[0]
    assert page.inner_text('#lfLive').startswith(last[1])
    assert '超過あり' in page.inner_text('#lfHistory')
    assert not page.is_visible('#lfCheckpoint')
    snap('second')
    click('#lfDiagnose')
    assert '第2周' in page.inner_text('#ldSpan')
    assert page.inner_text('#ldTime')==last[0]
    assert not page.is_visible('#ldShort')
    click('#ldClose')
    frame(1430)
    click('#lfPlay')
    wait_lap(3)
    frame(1438)
    click('#lfPlay')
    page.wait_for_function("document.querySelector('#lfPlay').innerText==='▶'")
    wait_lap(3)
    assert page.input_value('#lfScrub')=='1440'
    click('#lfLaps')
    page.check('#lfContinuous')
    click('#lfApplyLaps')
    wait_lap(4)
    assert page.get_attribute('#lfOrbit','data-limit')=='∞'
    click('#lfLaps')
    click('#lfNextLap')
    wait_lap(5)
    click('#lfLaps')
    page.uncheck('#lfContinuous')
    page.fill('#lfLapLimit','1')
    click('#lfRestart')
    wait_lap(1)
    assert turn_end()==last
    click('#lfShort')
    assert page.get_attribute('#lfScrub','max')=='120'
    click('#lfBack')
    assert page.evaluate("LoomJobs.state.designs.map(d=>d.results)")==before
    click('#ltSun')
    wait_lap(1)
    prior=turn_end()
    click('#lfLaps')
    click('#lfNextLap')
    wait_lap(2)
    click('#lfReset')
    assert page.inner_text('#lfTime')==prior[0]
    assert page.inner_text('#lfLive').startswith(prior[1])
    page.select_option('#lfPick','1')
    for lap in (3,4):
        click('#lfLaps')
        click('#lfNextLap')
        wait_lap(lap)
        assert '条件外あり' in page.inner_text('#lfHistory')
        assert '計算条件外' in page.inner_text('#lfStatus')
        assert 'エネルギー誤差' in page.inner_text('#lfReason')
    assert not errors,errors
    page.close()
    print('PASS',width,height,'tether lap continuation, fixed count, continuous, restart, absolute time',flush=True)


if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=str(CHROME) if CHROME.is_file() else None,
                             args=['--enable-unsafe-swiftshader'])
        try:
            for dims in [(1360,860),(390,844),(320,640),(844,390)]:
                exercise(b,*dims)
        finally:
            b.close()
