"""Check the self-contained solar replay in Chromium. Requires Python Playwright."""
from pathlib import Path
import json
import os
import re
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
APP = ROOT / 'LUNA60-Solar.html'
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
    page.set_default_timeout(12000)
    return errors


def state(frame):
    return frame.evaluate('window.sunLab.state()')


def ready(frame):
    frame.wait_for_function("!!window.sunLab")
    frame.evaluate("document.fonts.ready.then(()=>window.sunLab.play(false))")


def clean(page, errors):
    assert not errors, errors
    assert not re.search(r'NaN|undefined|Infinity', page.inner_text('body'))
    diff = page.evaluate('document.documentElement.scrollWidth - innerWidth')
    assert diff <= 2, (page.viewport_size, diff)


def verify_end(frame, case):
    status, distance = [frame.inner_text('#'+key) for key in ('result', 'distance')]
    assert case['status'] in status, (status, case['status'])
    # Compare the rounded player readout against the original simulation.
    value = distance.replace(',', '').strip()
    precision = 10 ** -len(value.partition('.')[2])
    error = abs(float(value) - case['end_km'])
    assert error <= precision*.51 + .001, (distance, case['end_km'])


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
        button = page.locator(f'#stage button[data-al="{key}"]')
        button.tap() if mobile else button.click()
        assert state(page)['stage'] == key
        cases = stage['cases']
        assert state(page)['caseCount'] == len(cases) == page.locator('#case option').count()
        # Every numeric case is checked on desktop. Also exercise both ends of
        # every selector on narrow screens, including the final validation case.
        for i in range(len(cases)) if width >= 1200 else sorted({0, len(cases)-1}):
            page.select_option('#case', str(i))
            page.evaluate('sunLab.seek(1)')
            flags = state(page)
            assert flags['caseIndex'] == i and flags['fraction'] == 1 and not flags['playing']
            verify_end(page, cases[i])
            count += 1
        clean(page, errors)

    page.locator('#scrub').press('Home')
    assert state(page)['fraction'] == 0
    page.locator('#play').click()
    page.wait_for_function('sunLab.state().playing && sunLab.state().fraction > 0')
    page.locator('#play').click()
    assert not state(page)['playing']
    drag(page, '#chart', (.2,.5), (.69,.5))
    assert .48 < state(page)['fraction'] < .91
    before = state(page)['yaw']
    drag(page, '#sky', (.35,.46), (.63,.52))
    assert abs(before - state(page)['yaw']) > 1
    page.click('#scale')
    page.click('#scale')
    for enter, box, leave in [('#details', '#info', '#close'), ('#compare', '#all', '#closeAll')]:
        page.click(enter)
        page.locator(box).wait_for(state='visible')
        clean(page, errors)
        page.click(leave)
        page.locator(box).wait_for(state='hidden')
    clean(page, errors)
    page.close()
    print(f'PASS {width}×{height} AL9–14, {count} samples, playback, camera and dialogs', flush=True)


if __name__ == '__main__':
    data = json.loads(RESULTS.read_text(encoding='utf8'))
    assert [item['id'] for item in data['stages']] == list(range(9, 15))
    with sync_playwright() as pw:
        b = browser(pw)
        try:
            for viewport in [(1280,800), (390,844), (320,640), (844,390)]:
                exercise(b, data['stages'], *viewport)
        finally:
            b.close()
