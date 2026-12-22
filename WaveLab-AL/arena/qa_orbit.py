"""Check the long comparison, short checkpoint, reentry and analysis together."""
import os
from pathlib import Path
from qa_loom import APP, CHROME, sync_playwright


def exercise(browser, width, height):
    touch = width <= 844
    page = browser.new_page(offline=True, viewport=dict(width=width, height=height),
                            has_touch=touch, is_mobile=touch)
    page.set_default_timeout(16000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
    click = page.tap if touch else page.click

    def frame(number):
        page.wait_for_function("n=>+document.querySelector('#lfOrbit').dataset.frame===n", arg=number)

    def snap(label):
        if os.getenv('LOOM_QA_OUTPUT'):
            page.screenshot(path=Path(os.environ['LOOM_QA_OUTPUT'])/f'orbit-{label}-{width}.jpg',quality=88)

    page.goto(APP.as_uri())
    click('#loomStart')
    for name in ('359', 'Trained'):
        click('#lmFile')
        page.set_input_files('#lmInput',APP.with_name('Tether-Star7-'+name+'.json'))
        page.wait_for_selector('#lmLibrary',state='hidden')
        click('#lmQueueAdd')
    click('#lmTrials')
    click('#ltEarth')
    page.wait_for_selector('#lfOrbit')
    assert page.evaluate("""LoomJobs.state.designs.every(i=>i.results.earth.passed &&
        i.results.earth.full.valid && !i.results.earth.full.passed)""")
    page.select_option('#lfPick', '1')
    assert page.get_attribute('#lfScrub','max')=='1440'
    click('#lfCheckpoint')
    frame(120)
    assert '275 m' in page.inner_text('#lfLive')
    assert '拡大' in page.inner_text('#lfLive')
    assert '判定中' in page.inner_text('#lfStatus')
    assert not page.locator('#lfReturn').is_visible()
    page.select_option('#lfSpeed', '4')
    snap('checkpoint')
    click('#lfShort')
    frame(120)
    assert page.get_attribute('#lfScrub','max')=='120'
    assert page.inner_text('#lfStatus')=='短期合格'
    click('#lfFull')
    assert page.input_value('#lfPick')=='1'
    assert page.input_value('#lfSpeed')=='4'
    page.wait_for_function("Number(document.querySelector('#lfScrub').value)>160")
    click('#lfBreach')
    frame(146)
    assert '失敗' in page.inner_text('#lfStatus')
    assert '581.0' in page.inner_text('#lfTime')
    click('#lfPeak')
    frame(1157)
    page.select_option('#lfSpeed','.25')
    click('#lfDiagnose')
    assert page.input_value('#ldScrub')=='1157'
    click('#ldJump')
    assert page.input_value('#ldScrub')=='146'
    click('#ldClose')
    frame(146)
    assert page.input_value('#lfSpeed')=='.25'
    page.locator('#lfScrub').press('End')
    frame(1440)
    assert '7.97 km' in page.inner_text('#lfLive')
    assert '8 km' in page.inner_text('#lfPosition')
    snap('end')
    click('#lfPrev')
    click('#lfCheckpoint')
    assert '275 m' in page.inner_text('#lfLive')
    assert page.inner_text('#lfStrain')=='0%'
    click('#lfReturn')
    frame(1295)
    assert '再進入' in page.inner_text('#lfLive') and '失敗' in page.inner_text('#lfStatus')
    assert page.evaluate("""() => [...document.querySelectorAll('.lfHeader,.lfLive,#lfMoments,.lfControls,.lfResults')].every(
      el=>el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().right<=innerWidth+1)""")
    snap('return')
    click('#lfPeak')
    frame(720)
    assert '4.1 km' in page.inner_text('#lfLive')
    snap('peak')
    click('#lfDiagnose')
    click('#ldReturn')
    assert page.input_value('#ldScrub')=='1295'
    click('#ldClose')
    frame(1295)
    click('#lfBack')
    assert '1周 失敗' in page.inner_text('#ltCards')
    click('#ltSun')
    page.wait_for_selector('#lfOrbit')
    page.locator('#lfScrub').press('End')
    frame(1440)
    assert '365.' in page.inner_text('#lfTime')
    click('#lfBack')
    if not touch:
        # Large batches start short. Only recalculate the selected design for a full orbit.
        page.evaluate("""() => { for(let i=0;i<21;i++)LoomJobs.add(LoomModel.shape('ring')); }""")
        click('#ltEarth')
        page.wait_for_selector('#lfOrbit')
        assert page.get_attribute('#lfScrub','max')=='120'
        page.select_option('#lfPick','1')
        click('#lfFull')
        page.wait_for_selector('#lfScrub[max="1440"]')
        assert page.locator('#lfPick option').count()==1
        click('#lfCheckpoint')
        assert '275 m' in page.inner_text('#lfLive')
        click('#lfBack')
        assert page.locator('#ltCards article').count()==23
    assert not errors,errors
    page.close()
    print('PASS', width,height,'checkpoint, further drift, passive return and time range',flush=True)


if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=str(CHROME) if CHROME.is_file() else None,
                             args=['--enable-unsafe-swiftshader'])
        try:
            for dims in [(1360,860),(390,844),(320,640),(844,390)]:
                exercise(b,*dims)
        finally:
            b.close()
