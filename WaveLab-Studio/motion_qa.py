"""Exercise the built offline viewer with real pointer and keyboard actions.

Run python motion_qa.py after building the HTML. No captures or files are saved.
"""
import math
import sys

sys.dont_write_bytecode = True
from qa import browser, load, sync_playwright


def check_3d(page, kind, frame, unit, time):
    page.locator('#flightDialog').wait_for(state='hidden')
    state = page.evaluate('flight.status()')
    assert state['time'] == time and not state['playing'] and state['mode'] == 0
    row = state['row']
    view = page.evaluate('flight.vectorStatus()')
    assert view['axes'] and view['on'] and view['t'] == time
    assert (view['kind'], view['frame'], view['unit']) == (kind, frame, unit), view
    vectors = {v['key']: v for v in view['current']}
    if kind == 'actual':
        assert math.isclose(vectors[kind]['magnitude'], row['speed'], rel_tol=1e-12)
    elif kind == 'velocity':
        assert math.isclose(vectors[kind]['magnitude'], math.hypot(*row['v']) * 1000, rel_tol=1e-12)
    else:
        for key, field in [('solar', 'Fsolar'), ('beam', 'Fbeam'), ('sum', 'F')]:
            expected = math.hypot(*row[field]) * 1e9  # No drag in the trained Earth case.
            assert math.isclose(vectors[key]['magnitude'], expected, rel_tol=1e-12)
    assert page.locator('#vectorKey').is_visible()


def exercise(page, errors, width, height):
    print('Testing', width, height, flush=True)
    page.set_viewport_size(dict(width=width, height=height))
    page.evaluate("flight.preset('trained'); flight.seek(0,0)")
    dialog = page.locator('#flightDialog')

    def click(key):
        page.locator('#' + key).click()

    def layout():
        assert not errors, errors
        assert dialog.is_visible()
        overflow = page.evaluate("""() => ['flightDialog','sfBody','sfFoot'].map(id=>{
          const e=document.getElementById(id);return [id,e.scrollWidth-e.clientWidth]
        })""")
        assert max(v for _, v in overflow) <= 1, (width, height, overflow)
        content = page.inner_text('#moShell')
        assert not any(s in content for s in ['NaN', 'Infinity', 'undefined']), content

    def at(seconds):
        assert page.inner_text('#moTime') == f'{seconds} 秒'

    def pressed(key):
        assert page.get_attribute('#' + key, 'aria-pressed') == 'true', key

    def escape():
        page.keyboard.press('Escape')
        dialog.wait_for(state='hidden')

    click('motionOpen')
    at(0)
    assert '一致' in page.inner_text('#moTrend')
    assert '同じ位置' in page.inner_text('#moCard')
    assert page.locator('#moBack').is_disabled()
    layout()
    escape()

    page.evaluate('flight.seek(586,0)')
    before = page.evaluate('flight.status()')
    click('motionOpen')
    at(586)
    click('moPlane1')
    pressed('moPlane1')
    click('moPage1')
    layout()
    click('moToTest')
    pressed('moPage2')
    click('moH450')
    click('moSkip')
    labels = page.inner_text('#moCard .moStats')
    assert '938 秒' in labels and '946 秒' in labels, labels
    layout()
    click('moEvent')
    at(946)
    click('moReset')
    at(586)
    click('moPage3')
    page.locator('#moExtra summary').click()
    layout()
    page.locator('#moSeek').press('ArrowRight')
    at(587)
    escape()
    assert page.evaluate('flight.status()') == before, 'Local scrub changed the flight'

    click('vectorOpen')
    click('motionVector')
    pressed('moPage0')
    click('moAhead')
    click('moOrbit3')
    check_3d(page, 'actual', 'inertial', 'm/s', 587)
    click('motionOpen')
    click('moBack')
    click('moRel3')
    check_3d(page, 'velocity', 'orbit', 'mm/s', 586)
    click('fluxOpen')
    click('motionFlux')
    pressed('moPage1')
    click('moForce3')
    check_3d(page, 'light', 'orbit', 'nN', 586)
    assert not errors, errors
    print('PASS', width, height, 'forecast, scrub, Esc, navigation and paused 3D vectors', flush=True)


if __name__ == '__main__':
    with sync_playwright() as pw:
        b = browser(pw)
        try:
            page, errors = load(b, 390, 844)
            for size in [(390, 844), (320, 640), (1366, 768), (740, 360)]:
                exercise(page, errors, *size)
        finally:
            b.close()
