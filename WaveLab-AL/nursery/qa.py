"""Check the self-contained physical life experiment viewer in Chromium. Requires Python Playwright."""
from pathlib import Path
import csv
import json
import math
import os
import re
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
APP = ROOT / 'LUNA60-Nursery.html'
RESULTS = ROOT / 'results.json'


def browser(pw):
    chrome = Path(os.environ.get('CHROME_BIN', 'C:/Program Files/Google/Chrome/Application/chrome.exe'))
    return pw.chromium.launch(executable_path=str(chrome) if chrome.is_file() else None,
                              headless=True, args=['--disable-background-timer-throttling'])


def watch(page):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('request', lambda r: errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
    page.set_default_timeout(15000)
    return errors


def state(frame):
    return frame.evaluate('window.nursery.state()')


def ready(frame):
    frame.wait_for_function("!!window.nursery")
    frame.evaluate("document.fonts.ready.then(()=>window.nursery.play(false))")


def clean(page, errors):
    assert not errors, errors
    assert not re.search(r'NaN|undefined|Infinity', page.inner_text('body'))
    diff = page.evaluate('document.documentElement.scrollWidth - innerWidth')
    assert diff <= 2, (page.viewport_size, diff)


def drag(page, selector, start, finish):
    el = page.locator(selector)
    el.scroll_into_view_if_needed()
    box = el.bounding_box()
    assert box and box['height'] > 20 and box['width'] > 120, (selector, box)

    def pt(frac):
        return (box['x']+box['width']*frac[0], box['y']+box['height']*frac[1])

    page.mouse.move(*pt(start))
    page.mouse.down()
    page.mouse.move(*pt(finish), steps=6)
    page.mouse.up()


def choose(page, selector, mobile):
    item = page.locator(selector)
    item.tap() if mobile else item.click()


def play_controls(page):
    page.locator('#scrub').press('Home')
    assert state(page)['fraction'] == 0
    page.locator('#play').click()
    page.wait_for_function('nursery.state().playing && nursery.state().fraction > 0')
    page.locator('#play').click()
    assert not state(page)['playing']
    drag(page, '#chart', (.2,.5), (.69,.5))
    assert .48 < state(page)['fraction'] < .91
    before = state(page)['yaw']
    drag(page, '#sky', (.35,.46), (.63,.52))
    assert abs(before - state(page)['yaw']) > 1


def dialogs(page, errors, stages):
    for enter, box, leave in [('#details', '#info', '#close'), ('#matrix', '#all', '#closeAll')]:
        page.click(enter)
        page.locator(box).wait_for(state='visible')
        clean(page, errors)
        if box == '#info' and page.viewport_size['width'] >= 1200:
            snapshot = state(page)
            case = stages[snapshot['stage']-15]['cases'][snapshot['caseIndex']]
            with page.expect_download() as export:
                page.click('#save')
            with export.value.path().open(encoding='utf-8-sig', newline='') as f:
                header, *rows = csv.reader(f)
            assert len(header) == 14 and header[0] == 'seconds'
            assert [[float(cell) for cell in row] for row in rows] == case['samples']
        if box == '#all':
            rows = page.locator('#matrixGrid td[data-pass]').evaluate_all("""cells=>cells.map(
              x=>[Number(x.dataset.row),Number(x.dataset.col),x.dataset.pass])""")
            expected = [[s['id'],col,str(flag).lower()] for s in stages
                        for col, flag in enumerate(s['retest'], start=15)]
            assert sorted(rows) == expected, (len(rows), len(expected))
        page.click(leave)
        page.locator(box).wait_for(state='hidden')


def verify_end(frame, case):
    status = frame.inner_text('#result')
    expected = '成功' if case['passed'] else '失敗'
    assert expected in status, (status, expected, case['name'])
    actual = float(frame.get_attribute('#distance', 'data-raw'))
    last = case['samples'][-1][7]
    assert math.isclose(actual, last, abs_tol=1e-8, rel_tol=1e-7), (actual, last, case['name'])
    assert case['reason'] in frame.inner_text('#reason'), case['reason']


def exercise(b, stages, width, height):
    mobile = width < 520
    page = b.new_page(viewport=dict(width=width, height=height),
                      is_mobile=mobile, has_touch=mobile, device_scale_factor=2 if mobile else 1)
    errors = watch(page)
    page.goto(APP.as_uri())
    ready(page)
    count = 0
    for stage in stages:
        key = stage['id']
        if key in (15,19,23,27):
            phase = (15,19,23,27).index(key) + 1
            choose(page, f'#phase button[data-phase="{phase}"]', mobile)
        choose(page, f'#stage button[data-al="{key}"]', mobile)
        assert state(page)['stage'] == key
        cases = stage['cases']
        assert len(cases) == page.locator('#case option').count()
        # All endpoints on desktop, first held-out trial per stage on smaller displays.
        indices = range(len(cases)) if width >= 1200 else [2]
        for index in indices:
            page.select_option('#case', str(index))
            page.evaluate('nursery.seek(1)')
            flags = state(page)
            assert flags['caseIndex'] == index and flags['fraction'] == 1 and not flags['playing']
            verify_end(page, cases[index])
            count += 1
        clean(page, errors)
        if key in (15, 32):
            play_controls(page)
            dialogs(page, errors, stages)
    page.click('#matrix')
    page.locator('#matrixGrid tbody button').first.click()
    assert state(page)['stage'] == 15 and not page.is_visible('#all')
    clean(page, errors)
    page.close()
    print(f'PASS {width}×{height} AL15–32, {count} cases, playback, camera and dialogs', flush=True)


if __name__ == '__main__':
    data = json.loads(RESULTS.read_text(encoding='utf8'))
    assert [item['id'] for item in data['stages']] == list(range(15, 33))
    with sync_playwright() as pw:
        b = browser(pw)
        try:
            for viewport in [(1280,800), (390,844), (320,640), (844,390)]:
                exercise(b, data['stages'], *viewport)
        finally:
            b.close()
