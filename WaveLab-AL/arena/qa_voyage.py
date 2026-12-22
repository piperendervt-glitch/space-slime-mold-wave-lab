"""Check the built, offline Arena orbit/optics UI. No saved profile or test fixtures.

Run python qa_voyage.py after build.py. Requires Playwright + Chromium or Chrome.
Input is through the public controls. Read-only inspection verifies the playback
against the same samples supplied to the renderer and downloadable CSV.
"""
import csv
import math
import os
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

APP = Path(__file__).with_name('LUNA60-Arena.html').resolve()
CHROME = Path(os.environ.get('CHROME_BIN', 'C:/Program Files/Google/Chrome/Application/chrome.exe'))


class Checks:
    def __init__(self, page, mobile):
        self.page = page
        self.mobile = mobile
        self.find = page.locator

    def click(self, selector):
        el = self.find(selector)
        if self.mobile:
            el.tap()
        else:
            el.click()

    def pressed(self, selector, expected=True):
        assert self.find(selector).get_attribute('aria-pressed') == str(expected).lower(), selector

    def text(self, selector):
        return self.find(selector).inner_text()

    def read(self, expression):
        return self.page.evaluate(f'() => {{ const v=arena.voyage.state(); return {expression} }}')

    def fits(self):
        width, visible = self.find('#panel').evaluate('el=>[el.scrollWidth,el.clientWidth]')
        assert width <= visible + 2, (self.text('#title'), width, visible)
        assert not any(w in self.text('#panel') for w in ('NaN', 'Infinity', 'undefined'))

    def waves(self):
        self.find('canvas.wiSpace').wait_for()
        self.fits()
        assert '60 GHz' in self.text('.wiHeading')
        assert self.find('[data-ray]').count() == 5
        before = self.text('[data-ray="3"] strong')
        assert 'nN' in before
        self.click('[data-wi="before"]')
        self.pressed('[data-wi="before"]')
        self.click('[data-wi="now"]')
        assert self.text('[data-ray="3"] strong') == before
        self.click('[data-wi="explode"]')
        self.pressed('[data-wi="explode"]')
        self.click('[data-wi="pause"]')
        self.click('[data-ray="1"]')
        self.pressed('[data-ray="1"]', False)
        self.find('.wiTime input').press('Home')
        assert float(self.text('[data-ray="4"] strong').split()[0]) == 0
        self.find('.wiTime input').press('End')
        assert float(self.text('[data-ray="4"] strong').split()[0]) > 0
        self.click('[data-wi="reset"]')
        self.click('#waveBack')
        assert self.find('.wiSpace').count() == 0

    def journal(self):
        self.fits()
        assert self.find('.historyMasks canvas').count() == 2
        bar = self.find('.scrollTrace')
        assert int(bar.get_attribute('max')) > 0
        end = self.text('.traceStep')
        bar.press('Home')
        assert '開始時' in self.text('.traceStep')
        assert float(self.find('.traceCursor').get_attribute('cx')) == 10
        bar.press('End')
        assert self.text('.traceStep') == end
        assert float(self.find('.traceCursor').get_attribute('cx')) == 470
        self.click('#logBack')

    def sensing(self):
        self.pressed('[data-sense="chain"]')
        self.fits()
        assert self.find('#senseValues .pass').count() == 1
        self.find('#s_length').select_option('100000')
        assert self.find('#senseValues .miss').count() == 1
        self.find('#s_count').select_option('101')
        assert self.find('#senseValues .pass').count() == 1
        self.click('#star')
        self.pressed('#star', False)
        assert '方向基準' in self.text('#senseValues')
        self.click('[data-sense="frame"]')
        self.find('#s_count').select_option('1')
        frame = self.text('#senseValues')
        self.find('#s_phase').select_option('-1')
        assert self.text('#senseValues') == frame
        self.click('[data-sense="pin"]')
        self.find('#s_angle').select_option('0')
        assert self.text('#senseValues .def b >> nth=0').startswith('0 ')
        self.find('#s_angle').select_option('45')
        assert not self.text('#senseValues .def b >> nth=0').startswith('0 ')
        self.click('[data-sense="chain"]')
        assert self.find('#s_count').input_value() == '2'
        self.find('#s_world').select_option('sun')
        assert self.find('#s_world').input_value() == 'sun'
        self.click('[data-sense="relay"]')
        self.fits()

        def output():
            return [float(t.split()[0].replace(',', '')) for t in self.find('#rays b').all_text_contents()]

        a, b = output()
        assert a > 700 and b < 1
        self.click('[data-port="1"]')
        a, b = output()
        assert a < 1 and b > 700
        self.click('[data-mask="unit"]')
        self.pressed('[data-mask="unit"]')
        self.click('[data-mask="before"]')
        self.click('[data-mask="trained"]')
        old = self.text('#layers')
        self.click('[data-budget="fixedTotal"]')
        assert self.find('#layers .mBar').count() == 4 and self.text('#layers') != old
        self.click('#viewRelay')
        self.waves()
        self.click('#viewTrace')
        self.fits()
        assert self.text('.trResult').startswith('A')
        self.click('[data-angle="1"]')
        assert self.text('.trResult').startswith('B')
        for i in [1, 2, 3]:
            self.click(f'[data-case="{i}"]')
            assert '識別できず' in self.text('.trResult')
        self.click('[data-case="0"]')
        self.find('[data-var="waitS"]').press('End')
        assert '識別できず' in self.text('.trResult')
        self.find('[data-var="waitS"]').press('Home')
        assert self.text('.trResult').startswith('B')
        self.click('#senseBack')

    def report(self, world):
        self.click('#odReport')
        self.fits()
        n = self.read('v.passengers.length')
        assert self.find('[data-od]').count() == n
        with self.page.expect_download() as event:
            self.click('#odCSV')
        file = event.value
        assert file.suggested_filename == f'LUNA60-{world}.csv'
        with file.path().open(encoding='utf8', newline='') as handle:
            rows = list(csv.DictReader(handle))
        assert len(rows) == 721 * n
        assert all(r['world'] == world for r in rows)
        expected = self.read('v.data.summary.map(s=>s.final)')
        for row, error in zip(rows[-n:], expected):
            assert math.isclose(float(row['error_mm']), error, abs_tol=1e-9)
        assert math.isclose(float(rows[-1]['time_s']), self.read('v.data.duration'))
        self.click('#x')

    def launch(self, world):
        self.fits()
        self.click('#launch')
        self.find('#odSky').wait_for(timeout=20000)
        assert self.read('v.data.world') == world
        assert self.read('v.data.rows.length') == 721
        self.find('#odSeek').press('End')
        assert self.read('v.pos===720 && !v.playing')
        self.find('#odSeek').press('Home')
        assert self.read('v.pos') == 0
        self.click('#odLocal')
        self.pressed('#odLocal')
        self.find('#odSelect').select_option('1')
        assert self.read("v.mode==='swarm' && v.focus===1")
        self.click('#odHome')
        self.click('#odGlobe')
        self.pressed('#odGlobe')

    def run(self):
        self.page.goto(APP.as_uri())
        self.click('#earthRoute')
        self.click('[data-check="beam"][value="true"]')
        self.launch('earth')
        assert self.read('v.opts.beam && v.earlier.length===v.passengers.length')
        assert self.read('v.data.rows[0].units[1].received.id===1')
        assert '受信' in self.text('#odSignal')
        self.click('#odWhy')
        self.fits()
        self.click('#timelineDetail')
        self.journal()
        self.click('#beamDetail')
        self.waves()
        self.click('#radioDetail')
        assert self.find('#signals').evaluate('el=>el.open')
        assert self.find('.transmit').count() == 1
        self.click('#useTether')
        self.sensing()
        self.find('#odDetailSeek').press('End')
        assert self.read('v.pos') == 720
        self.click('#x')
        self.report('earth')
        self.click('#odSetup')
        self.click('[data-planet="sun"]')
        for field in ['beam', 'sensors', 'radio']:
            self.click(f'[data-check="{field}"][value="false"]')
        self.find('#sign').select_option('-1')
        self.launch('sun')
        assert self.read('v.data.deltaV===-400 && !v.earlier')
        assert self.read('v.data.rows.every(r=>r.units.every(u=>!u.observed && !u.received && !u.hit))')
        self.click('#odWhy')
        self.click('#radioDetail')
        assert '測位を切った' in self.text('#signals')
        assert self.find('.transmit').count() == 0
        self.click('#x')
        self.find('#odSeek').press('End')
        self.report('sun')
        self.click('#odExit')
        self.find('#sunRoute').wait_for()
        assert not self.read('arena.voyage.live')
        assert self.find('#odSky').count() == 0


def main():
    assert APP.exists(), 'Build LUNA60-Arena.html first'
    with sync_playwright() as pw, TemporaryDirectory() as temp:
        browser = pw.chromium.launch(
            executable_path=str(CHROME) if CHROME.is_file() else None, downloads_path=temp,
            headless=True, args=['--enable-unsafe-swiftshader'],
        )
        try:
            for width, height, mobile in [(1360, 840, False), (390, 844, True)]:
                context = browser.new_context(
                    viewport={'width': width, 'height': height}, offline=True, has_touch=mobile,
                    is_mobile=mobile, device_scale_factor=2 if mobile else 1,
                )
                page = context.new_page()
                page.set_default_timeout(7000)
                errors = []
                page.on('pageerror', lambda exc: errors.append(str(exc)))
                page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
                context.on('request', lambda req: errors.append(req.url) if req.url.startswith(('http:', 'https:')) else None)
                try:
                    Checks(page, mobile).run()
                finally:
                    context.close()
                    assert not errors, errors
                print('PASS offline', width, height, 'Earth, Sun, CSV, history, beam and sensing', flush=True)
        finally:
            browser.close()


if __name__ == '__main__':
    main()
