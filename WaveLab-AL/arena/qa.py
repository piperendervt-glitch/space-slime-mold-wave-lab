"""Exercise the offline Arena bundle with real mouse/touch input.

Requires Python Playwright and Chrome (or bundled Chromium). Run build.py first.
The page state is read only for assertions. Every game change goes through the UI.
"""
from pathlib import Path
import json
import math
import os

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
APP = ROOT / 'LUNA60-Arena.html'
CHROME = Path(os.environ.get('CHROME_BIN', 'C:/Program Files/Google/Chrome/Application/chrome.exe'))


def observe(page, expression):
    return page.evaluate(f'() => {{const s=arena.state(), b=s.board; return {expression} }}')


def wait(page, condition, timeout=15000):
    page.wait_for_function(
        f'() => {{const s=arena.state(), b=s.board; return {condition} }}',
        timeout=timeout,
    )


def drag(page, touch):
    """Send a real pointer sequence from the palette to the launch grid."""
    box = page.locator('[data-kind="2"]').bounding_box()
    origin = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
    launch = page.evaluate('arena.project([0,0,0])')
    target = launch['x'], launch['y']
    assert page.evaluate('([x,y])=>document.elementFromPoint(x,y)?.id', target) == 'space'
    if not touch:
        page.mouse.move(*origin)
        page.mouse.down()
        page.mouse.move(*target, steps=14)
        page.mouse.up()
        return
    session = page.context.new_cdp_session(page)
    for i in range(15):
        x, y = [a + (b - a) * i / 14 for a, b in zip(origin, target)]
        session.send('Input.dispatchTouchEvent', {
            'type': 'touchMove' if i else 'touchStart', 'touchPoints': [{'x': x, 'y': y}],
        })
    session.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    session.detach()


def play(page, touch=False):
    def click(selector):
        item = page.locator(selector)
        item.tap() if touch else item.click()

    def menu(key):
        click('#menu')
        click('#actions #' + key)

    def finish():
        wait(page, 'b.t === b.m.duration && !b.play && !s.busy && !b.units.some(u=>u.learning)', 35000)

    page.goto(APP.as_uri())
    click('[data-level="1"]')
    click('[data-n="10"]')
    drag(page, touch)
    wait(page, 'b.units.length===10')
    assert observe(page, 'b.units.every(u=>u.kind===2 && !u.trained && !u.generation)')
    assert observe(page, 'School.neighbours(b.units).length > 0')
    assert observe(page, 's.armed===null')
    if touch:
        assert page.locator('#deck').is_hidden()
    # Keep the real time progression. Only accelerate using the game's own controls.
    # Chromium suppresses immediate taps at the end of a touch-drag gesture.
    wait(page, 'b.t >= 240')
    menu('speed')
    click('[data-speed="4800"]')
    finish()
    assert observe(page, 's.speed===4800 && b.units.every(u=>u.result.reached && !u.result.passed)')
    assert '通過 0 / 10' in page.locator('#score').inner_text()
    assert '逸脱' in page.locator('#tag').inner_text()
    menu('learnAll')
    finish()
    assert observe(page, 'b.units.every(u=>u.result.passed && u.trained && u.generation>0)')
    assert observe(page, 's.cleared.includes(1)')
    assert '通過 10 / 10' in page.locator('#score').inner_text()
    report = observe(page, '({round:b.round, exchanges:b.exchanges, error:b.units[0].result.error})')
    assert report['round'] == 3 and report['exchanges'] > 0
    assert math.isclose(report['error'], 8.138521492267177, abs_tol=1e-7)
    print('touch' if touch else 'mouse', '×10, 0→10 passed', report, flush=True)
    menu('results')
    assert page.locator('[data-unit] .pass').count() == 10
    click('[data-unit="1"]')
    click('#genes')
    click('#saveAs')
    name = '通信型 01・保存先'
    page.locator('#skillname').fill(name)
    click('[data-lock="2"]')
    click('#keep')
    wait(page, 's.tree.length===1')
    parent = observe(page, 's.tree[0]')
    assert parent['name'] == name and parent['locks'] == 2
    assert parent['h'] == observe(page, 'b.units[0].h') and len(parent['h']) == 512
    assert observe(page, 'b.units[0].locks===2 && b.units[0].parent===s.tree[0].id')
    if touch:
        click('#x')
        return

    # An unchanged branch transfers a known good mask into a different environment.
    click('#fork')
    page.locator('#skillname').fill('課題 02 の分岐')
    click('#keep')
    branch = observe(page, 's.tree[1]')
    assert branch['parent'] == parent['id'] and branch['locks'] == 2
    assert branch['h'] == parent['h']
    click('#x')
    menu('missions')
    click('[data-level="2"]')
    click('[data-n="1"]')
    click('#deck .liblink')
    click(f'[data-skill="{branch["id"]}"]')
    click('#apply')
    pos = page.evaluate('arena.project([0,0,0])')
    page.mouse.click(pos['x'], pos['y'])
    wait(page, 'b.m.id===2 && b.units.length===1')
    finish()
    assert observe(page, 'b.units[0].h') == parent['h']
    assert observe(page, 'b.units[0].parent===s.tree[1].id && b.units[0].locks===2 && !b.units[0].result.passed')
    menu('learn')
    finish()
    child = observe(page, 'b.units[0].h')
    assert child[:256] != branch['h'][:256], 'Unlocked lower phase plate did not change'
    assert child[256:] == branch['h'][256:], 'Locked upper plate changed during training'
    assert observe(page, 's.tree') == [parent, branch], 'Parent or branch was mutated'
    assert observe(page, 'b.units[0].result.passed && s.cleared.includes(2)')
    summary = observe(page, '({round:b.round, initial:b.units[0].initial, error:b.units[0].result.error})')
    assert summary['round'] == 11 and summary['initial'] > summary['error']
    menu('saveSkill')
    page.locator('#skillname').fill('固定して再学習')
    click('#keep')
    saved = observe(page, 's.tree')
    assert saved[2]['parent'] == branch['id'] and saved[2]['h'] == child
    assert saved[:2] == [parent, branch]
    with page.expect_download() as event:
        click('#export')
    exported = json.loads(event.value.path().read_text(encoding='utf8'))
    assert exported == {'format': 'luna-skills-1', 'tree': saved}
    page.reload()
    wait(page, 's.tree.length===3 && s.cleared.includes(1) && s.cleared.includes(2)')
    assert observe(page, 's.tree') == saved
    print('transfer, layer 2 lock, ancestry, JSON and reload PASS', summary, flush=True)


def main():
    assert APP.is_file(), 'Run python build.py to generate the Arena bundle first'
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=str(CHROME) if CHROME.is_file() else None,
            headless=True, args=['--enable-unsafe-swiftshader'],
        )
        for width, height, touch in [(1440, 900, False), (390, 844, True)]:
            context = browser.new_context(
                viewport={'width': width, 'height': height}, offline=True,
                has_touch=touch, is_mobile=touch, device_scale_factor=2 if touch else 1,
            )
            page = context.new_page()
            page.set_default_timeout(8000)
            errors = []
            page.on('pageerror', lambda exc: errors.append(str(exc)))
            page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
            context.on('request', lambda req: errors.append(req.url) if req.url.startswith(('http:', 'https:')) else None)
            try:
                play(page, touch)
            finally:
                context.close()
                assert not errors, errors
        browser.close()
    print('PASS: desktop and touch, offline, no console or script errors.')


if __name__ == '__main__':
    main()
