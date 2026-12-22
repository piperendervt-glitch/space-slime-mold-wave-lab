"""Exercise the offline wave playback controls in a disposable Arena build.

Run python qa_slow.py with Playwright and Chrome/Chromium installed.
Set CHROME_BIN to override the executable path in qa_voyage.py.
"""
import math
from pathlib import Path
from tempfile import TemporaryDirectory

import build
from qa_voyage import CHROME, Checks, sync_playwright


def check(page, url, mobile):
    ui = Checks(page, mobile)
    page.goto(url)
    ui.click('#earthRoute')
    ui.click('[data-check="beam"][value="true"]')
    ui.click('#launch')
    page.wait_for_selector('#odSky', timeout=30000)
    page.locator('#odSeek').press('End')
    ui.click('#odWhy')
    ui.click('#beamDetail')
    page.wait_for_selector('#wiRate')
    ui.fits()
    pause, step = '[data-wi="pause"]', '[data-wi="step"]'
    assert page.input_value('#wiRate') == '1'
    assert page.is_disabled(step) == (not mobile)
    assert page.locator('.wiPlayback').evaluate(
        'e=>e.scrollWidth <= e.clientWidth+1 && e.getBoundingClientRect().bottom<innerHeight')
    if not mobile:
        ui.click(pause)
    page.fill('#wiDegrees', '32.5')
    page.wait_for_selector('.wiSpace[data-angle="32.5"]')
    ui.click('[data-wi="section"]')
    ui.fits()

    def physical_state():
        return (page.locator('.wiSpace').evaluate('e=>({...e.dataset})'),
                ui.text('#wiForce'), ui.text('.wiReadings'), ui.text('.wiTime'),
                ui.read('[v.pos, v.data.lap, v.playing]'))

    def cycles():
        return float(page.get_attribute('.wiPhase', 'data-cycles'))

    initial = physical_state()
    assert float(initial[0]['hit']) > 0
    before = cycles()
    canvas = page.locator('.wiSpace')
    still = canvas.screenshot()
    page.select_option('#wiRate', '0.05')
    page.wait_for_timeout(200)
    assert cycles() == before
    assert page.is_enabled(step)
    ui.click(step)
    assert math.isclose(cycles()-before, 1/24, abs_tol=1e-10)
    # At a quarter period the visible signed field must change.
    for _ in range(5):
        ui.click(step)
    assert math.isclose(cycles()-before, .25, abs_tol=1e-10)
    assert canvas.screenshot() != still
    assert physical_state() == initial
    ui.click(pause)
    assert page.is_disabled(step)
    for rate in ('0.05', '0.1', '0.25', '0.5', '1'):
        page.select_option('#wiRate', rate)
        # Measure the displayed phase against the same browser frame times.
        # Isolated software rendering can exceed the 125 ms frame-time cap.
        samples = page.evaluate("""() => new Promise(resolve=>{
          const phase=document.querySelector('.wiPhase'), rows=[];
          function sample(t) {
            rows.push([t, Number(phase.dataset.cycles)]);
            if(rows.length===6) resolve(rows);
            else requestAnimationFrame(sample);
          }
          requestAnimationFrame(sample);
        })""")
        duration = sum(min(125, t2-t1) for (t1, _), (t2, _) in zip(samples, samples[1:]))
        delta = samples[-1][1] - samples[0][1]
        assert duration > 0 and math.isclose(delta, duration*.00105*float(rate), abs_tol=1e-9), (rate, samples)
        assert physical_state() == initial
    ui.click(pause)
    stopped = cycles()
    ui.click('[data-wi="section"]')
    ui.click('[data-wi="transparent"]')
    assert cycles() == stopped
    assert ui.text('#wiForce') == initial[1]
    ui.click('#waveBack')
    assert not page.locator('.wiPhase').count()
    ui.click('#x')


def main():
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        # Do not overwrite the bundled game, even during concurrent development.
        app = Path(folder) / 'LUNA60-Arena.html'
        original = build.APP
        try:
            build.APP = app
            build.build()
        finally:
            build.APP = original
        browser = pw.chromium.launch(executable_path=str(CHROME) if CHROME.is_file() else None,
                                     args=['--enable-unsafe-swiftshader'])
        try:
            for width, height, mobile in [(1360, 840, False), (390, 844, True)]:
                context = browser.new_context(
                    viewport={'width': width, 'height': height}, has_touch=mobile,
                    offline=True, is_mobile=mobile, device_scale_factor=2 if mobile else 1,
                    reduced_motion='reduce' if mobile else 'no-preference')
                page = context.new_page()
                page.set_default_timeout(15000)
                errors = []
                page.on('pageerror', lambda e: errors.append(str(e)))
                page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
                try:
                    check(page, app.as_uri(), mobile)
                    assert not errors, errors
                    print('PASS', width, height, '5 rates, pause, 15-degree step, frozen physics', flush=True)
                finally:
                    context.close()
        finally:
            browser.close()


if __name__ == '__main__':
    main()
