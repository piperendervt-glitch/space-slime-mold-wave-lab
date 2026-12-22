"""Offline UI exercise. Includes a real 3000-run worker and 64 paired checks."""
import json
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright
from qa_loom import APP, CHROME


def exercise(page, mobile):
    click = page.tap if mobile else page.click
    select = page.select_option
    wait = page.wait_for_function
    count = lambda: page.locator('#ltCards article').count()

    def guide(step, room=False):
        click('#ltGuide' if room else '#lmGuide')
        assert page.locator('[data-lg-tab]').count() == 6
        click(f'[data-lg-tab="{step}"]')
        click('[data-lg="go"]')

    def finish():
        wait('!LoomJobs.state.designs.some(i=>i.job)', timeout=180000)
        assert not page.evaluate('LoomJobs.state.designs.map(i=>i.error).filter(Boolean)'), page.inner_text('#ltCards')

    def stage(s):
        click(f'[data-stage="{s}"]')

    def fleet(world, n):
        click('#lt' + world.title())
        page.wait_for_selector('#lfOrbit')
        click('#lfShort')
        assert page.locator('#lfPick option').count() == n
        select('#lfPick', '1')
        page.locator('#lfScrub').press('End')
        wait("document.getElementById('lfOrbit').dataset.frame==='120'")
        data = page.locator('#lfOrbit').evaluate('c=>({...c.dataset})')
        assert data['selected'] == '1' and int(data['passed'])+int(data['failed']) == n, data
        click('#lfCount')
        assert page.locator('#lfRows button').count() == n
        click('#lfRows button:first-child')
        assert page.input_value('#lfPick') == '0'
        assert page.evaluate('w=>LoomJobs.state.designs.filter(i=>i.selected).every(i=>i.results[w].valid)', world)
        print(world, 'pass', data['passed'], 'fail', data['failed'], flush=True)

    page.goto(APP.as_uri())
    click('#loomStart')
    guide(0)
    click('[data-shape=line]')
    click('[data-align=radial]')
    guide(1)
    page.wait_for_selector('#lmScrub')
    click('#lmStop')
    guide(2)
    assert count() == 1
    click('#ltBack')
    for shape in ('ring', 'cube'):
        click('[data-shape='+shape+']')
        if shape == 'cube':
            for axis, value in zip(('Tilt', 'Turn', 'Spin'), ('51', '33', '48')):
                selector = '#lm'+axis+'N'
                page.fill(selector, value)
                page.locator(selector).press('Tab')
        click('#lmQueueAdd')
    click('#lmTrials')
    assert count() == 3
    guide(3, True)
    page.fill('#ltSeed', '0')
    click('#ltTrain')
    assert 'シード' in page.inner_text('#ltNote')
    page.fill('#ltSeed', '603')
    select('#ltMethod', 'shape')
    click('#ltTrain')
    finish()
    assert page.evaluate('''LoomJobs.state.designs.every(i=>i.version===1&&
        i.runs[0].stage==='basic'&&i.runs[0].total===92&&i.runs[0].deform)''')
    assert page.evaluate('LoomJobs.state.designs[0].runs[0].after.passed') == 16
    assert page.evaluate('LoomJobs.state.designs[2].original.angles') == [51, 33, 48]
    assert page.evaluate("""() => {
        const ref = LoomModel.shape('cube');
        LoomModel.orient(ref, [51,33,48]);
        return JSON.stringify(ref.points) === JSON.stringify(LoomJobs.state.designs[2].original.points)
    }""")
    guide(4, True)
    fleet('earth', 3)
    click('#lfBack')
    guide(5, True)
    fleet('sun', 3)
    click('#lfEdit')
    click('#lmGuide')
    assert page.locator('.lgDone').count() == 6
    click('[data-lg=close]')
    click('#lmTrials')

    # Branch from the original, keep both learned versions and compare seeds.
    click('#ltNone')
    click('[data-select="3"]')
    select('[data-version="3"]', '0')
    stage('earth')
    select('#ltMethod', 'shape')
    if not mobile:
        select('#ltTrials', '3000')
        select('#ltChecks', '64')
    click('#ltTrain')
    if not mobile:
        click('#ltPause')
        assert page.evaluate('LoomJobs.state.paused')
        click('#ltBack')
        click('[data-shape=triangle]')
        click('#lmQueueAdd')
        click('#lmTrials')
        assert count() == 4
        assert page.evaluate('LoomJobs.state.designs[2].job.settings.holdout') == 64
        click('#ltPause')
        click('#ltBack')
        click('[data-shape=square]')
        click('#lmQueueAdd')
        click('#lmTrials')
        assert count() == 5
        select('#ltTrials', '60')
        select('#ltChecks', '16')
        click('#ltTrain')
    finish()
    cube = page.evaluate('LoomJobs.state.designs[2]')
    assert cube['version'] == 2 and cube['runs'][1]['parent'] == 0
    assert cube['original']['angles'] == [51, 33, 48]
    if not mobile:
        r = cube['runs'][1]
        assert (r['trials'], r['total'], r['before']['passed'], r['after']['passed']) == (3000, 3128, 0, 63)
        assert abs(r['after']['maxError'] - 358.516487259) < 1e-5, r['after']['maxError']
        print('Earth cube 3000 + 2 x 64', r['after']['maxError'], 'm', flush=True)
        assert page.evaluate('LoomJobs.state.designs.slice(3).every(i=>i.version===1)')
        click('#ltSelect')
    with page.expect_download() as target:
        click('#ltExport')
    doc = json.loads(target.value.path().read_text(encoding='utf8'))
    assert doc['schema']=='luna60-tether-search-1'
    assert next(i for i in doc['designs'] if i['id']==3)['runs']==cube['runs']
    select('[data-version="3"]', '1')
    if not mobile:
        # Reload with active and queued jobs. None may silently start on reload.
        select('#ltTrials', '3000')
        click('#ltTrain')
        click('#ltPause')
        assert page.evaluate("LoomJobs.state.designs.some(i=>i.job?.state==='queued')")
    page.reload()
    click('#loomStart')
    click('#lmTrials')
    assert page.input_value('[data-version="3"]') == '1'
    if not mobile:
        assert page.evaluate("LoomJobs.state.paused&&LoomJobs.state.designs.every(i=>i.job.state==='queued')")
        for item in (2, 3, 4, 5):
            click(f'[data-cancel="{item}"]')
        click('#ltPause')
        wait("LoomJobs.state.designs[0].job?.completed>0")
        click('[data-cancel="1"]')
        finish()
        assert page.evaluate('LoomJobs.state.designs[0].version') == 1
        click('#ltSelect')
        fleet('earth', 5)
        click('#lfBack')
    click('[data-edit="3"]')
    assert page.locator('#loomCanvas').is_visible()
    assert page.evaluate('LoomJobs.state.designs[2].runs.length') == 2


def main():
    with sync_playwright() as pw, TemporaryDirectory() as scratch:
        browser = pw.chromium.launch(executable_path=str(CHROME) if CHROME.is_file() else None,
                                     args=['--enable-unsafe-swiftshader'], downloads_path=scratch)
        try:
            for mobile in [False, True]:
                p = browser.new_page(viewport=dict(width=390,height=844) if mobile else dict(width=1280,height=850),
                                     has_touch=mobile,is_mobile=mobile,offline=True)
                p.set_default_timeout(22000)
                errors = []
                p.on('pageerror', lambda e: errors.append(str(e)))
                p.on('console', lambda m: errors.append(m.text) if m.type=='error' else None)
                p.on('request', lambda r: errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
                try:
                    exercise(p, mobile)
                finally:
                    p.close()
                    assert not errors, errors
                print('PASS', 'touch' if mobile else 'desktop', 'lessons, evolution, versions, fleet, export')
        finally:
            browser.close()


if __name__ == '__main__':
    main()
