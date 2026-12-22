"""Offline tests of the #097 viewer. Run after build.py; --long adds 3,653 days."""
import csv
import math
import json
import sys
from tempfile import TemporaryDirectory

from qa_voyage import APP, CHROME, Checks, sync_playwright


def exercise(p, width):
    c = Checks(p, width < 760)
    click, read, value = c.click, c.text, p.input_value

    def ready():
        p.wait_for_function("document.querySelector('#svWait')?.hidden", timeout=90000)
        assert not p.is_disabled('#svPlay')
        assert p.locator('#svPlot svg').count() == 1
        c.fits()

    def select(k, v):
        p.select_option('#sv' + k, v)
        ready()

    def end():
        p.locator('#svSeek').press('End')
        assert float(value('#svSeek')) == float(p.get_attribute('#svSeek', 'max'))
        c.pressed('#svPlay', False)

    p.goto(APP.as_uri())
    click('#sunStart')
    ready()
    best = value('#svPick')
    assert best == p.evaluate('SunData.best') and '097' in read('#svB')
    click('button[data-end="7200"]')
    assert p.get_attribute('#svSeek', 'max') == '7200'
    p.select_option('#svPlotType', 'angle')
    end()
    assert '2 時間' in read('#svClock') and '°/s' in read('#svSpin')
    click('#svPlay')
    p.wait_for_function("Number(document.getElementById('svSeek').value)>0")
    click('#svPlay')
    c.pressed('#svPlay', False)
    click('#svOrbit')
    end()
    assert p.is_visible('#svGlobe') and 'ずれ' in read('#svLegend')
    click('#svHome')
    click('#svShape')
    click('button[data-end="0"]')
    select('PlotType', 'x')
    select('Case', '4')
    click('#svJump')
    assert '離脱' in read('#svStatus')
    t = float(value('#svSeek'))
    end()
    assert t < float(value('#svSeek'))
    select('Compare', 'frozen')
    if width in (1360, 390):
        with p.expect_download() as event:
            click('#svData')
        with event.value.path().open(encoding='utf8') as f:
            rows = list(csv.DictReader(f))
        assert {r['mode'] for r in rows} == {'free', 'frozen'}
        assert all(r['id'] == best and int(r['case_index']) == 4 for r in rows)
        assert len({r['action'] for r in rows if r['mode'] == 'frozen'}) == 1
        assert len({r['action'] for r in rows if r['mode'] == 'free'}) > 1
        assert all(math.isclose(float(r['distance_m']), math.hypot(float(r['x_m']), float(r['z_m'])),
                                rel_tol=1e-10) for r in rows)
    # Rapid reselection must cancel any pending worker, including on mobile.
    p.select_option('#svDays', '1096')
    p.select_option('#svPick', '097')
    p.select_option('#svDays', '1')
    p.select_option('#svLimit', '1000')
    select('Compare', 'locked')
    assert '#097' in read('#svName') and float(p.get_attribute('#svSeek', 'max')) == 86400
    click('#svSweep')
    p.wait_for_function("Number(document.querySelector('#svGen').value)>=1", timeout=30000)
    click('#svSweep')
    ready()
    c.pressed('#svSweep', False)
    p.locator('#svGen').press('End')
    ready()
    assert value('#svPick') == p.evaluate('SunData.champions.at(-1)')
    click('#svLink')
    ready()
    click('#svDetail summary')
    c.fits()
    assert '重力勾配' in read('#svInfo')
    click('#svTrials summary')
    assert p.locator('#svRecords [data-pick]').count() >= 8
    c.fits()
    if width == 1360:
        click('[data-trial="1"]')
        ready()
        assert value('#svDays') == '1096' and value('#svLimit') == '10000'
        assert value('#svPick') == best and '不確実' in read('#svUncertainty')
        if '--long' in sys.argv:
            p.select_option('#svCase', '0')
            select('Days', '3653')
            click('#svOrbit')
            end()
            print('Extended', read('#svClock'), read('#svA'), read('#svB'), flush=True)
            assert float(value('#svSeek')) == 3653 * 86400
    if width in (1360, 390):
        select('Days', '1')
        g = p.evaluate('SunData.entries.find(e=>e.id===SunData.best).g')
        def upload(entry):
            obj = {'format': 'sun-night-1', 'generation': 432, 'entries': [entry]}
            p.set_input_files('#svFile', {'name': 'night.json', 'mimeType': 'application/json',
                                          'buffer': json.dumps(obj).encode()})
        candidate = dict(id='N024123', stage=2, score=35.8, g=g)
        upload(candidate)
        p.wait_for_function("document.querySelector('#svPick').value==='N024123'")
        ready()
        assert '432' in read('#svNotice') and '段階 2' in read('#svNotice')
        assert 'N024123' in read('#svA') and p.is_disabled('#svLink')
        assert 'N024123' not in read('#svRecords')
        upload(dict(candidate, id='<img src=x>'))
        p.wait_for_function("document.querySelector('#svNotice').className==='svError'")
        assert value('#svPick') == 'N024123' and not p.locator('#sunView img').count()
        upload(dict(candidate, id='N0001', g={**g, 'w': [1, 2, 'bad', 4]}))
        p.wait_for_timeout(125)
        assert value('#svPick') == 'N024123'
        upload(dict(candidate, id='N8222'))
        p.wait_for_function("document.querySelector('#svPick').value==='N8222'")
        ready()
        assert p.locator('#svPick optgroup option').count() == 1
        select('Pick', '097')
        assert not read('#svNotice')
        print('PASS', width, 'night import, validation, replacement and isolation', flush=True)
    click('#svBack')
    p.wait_for_selector('#earthRoute')
    print('PASS', width, 'replay, free pitch, orbital exit, comparison, ancestry, saved tests', flush=True)


if __name__ == '__main__':
    with sync_playwright() as pw, TemporaryDirectory() as tmp:
        browser = pw.chromium.launch(executable_path=str(CHROME) if CHROME.is_file() else None,
                                     args=['--enable-unsafe-swiftshader'], downloads_path=tmp)
        try:
            for w, h in [(1360, 840), (390, 844), (320, 640), (844, 390)]:
                errors = []
                p = browser.new_page(offline=True, viewport={'width': w, 'height': h},
                                     is_mobile=w < 760, has_touch=w < 760)
                p.set_default_timeout(15000)
                p.on('pageerror', lambda e: errors.append(str(e)))
                p.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
                p.on('request', lambda r: errors.append(r.url) if r.url.startswith(('https:', 'http:')) else None)
                try:
                    exercise(p, w)
                finally:
                    p.close()
                    assert not errors, errors
        finally:
            browser.close()
