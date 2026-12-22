"""Run the external plane-wave experiment offline in the standalone and linked games."""
import csv
import json
from qa import browser, home, load, sync_playwright

LAB = home.parent / 'WaveLab-AL/legacy/WaveLab'


def exercise(page, errors, linked):
    page.set_default_timeout(12000)
    js = page.evaluate
    lab = page.locator('#beLab')

    def click(key):
        page.locator('#be' + key).click()

    def choose(group, value):
        lab.locator(f'[data-{group}="{value}"]').click()

    def inspect():
        assert not errors, errors[:2]
        assert not any(t in lab.inner_text() for t in ('NaN', 'Infinity', 'undefined'))
        overflow = lab.evaluate("""root => [root,...root.querySelectorAll(
             '#beGrid,#beNav,#beVisual,#beControls,#beDesign,#beDrawing,#beTools,#beSettings,#beTrial'
           )].filter(x => x.clientWidth && x.scrollWidth>x.clientWidth+1).map(x => x.id)""")
        assert not overflow, overflow

    def save():
        click('Files')
        with page.expect_download() as download:
            click('Save')
        data = download.value.path().read_bytes()
        if page.locator('#beMenu').is_visible():
            click('Dismiss')
        return json.loads(data), data

    def slider(key, value):
        page.locator('#be' + key).evaluate("""(el,v) => {
            el.value=v; for(const event of ['input','change'])el.dispatchEvent(new Event(event,{bubbles:true}))
        }""", value)

    def finish(expected):
        slider('Time', 240)
        assert page.inner_text('#beNow') == '600 s'
        text = page.inner_text('#beVerdict')
        assert expected in text, (expected, text)
        inspect()

    def learn(expected):
        click('Fit')
        page.wait_for_function("!document.querySelector('#beFit').disabled", timeout=60000)
        finish(expected)

    if linked:
        page.click('#goLab')
        page.click('#toWave')
        original = js('editor.get()')
    click('Open')
    inspect()
    assert lab.locator('#beScene canvas').count() >= 1
    assert lab.locator('[data-motif]').count() == 9
    assert lab.locator('[data-tool]').count() == 8
    choose('motif', 'ring')
    choose('nn', 2)
    choose('step', 1)
    slider('angleB', -22)
    slider('switchTime', 210)
    choose('step', 0)
    choose('tool', 'grating')
    inspect()
    first, _ = save()
    # Edit a phase plane independently, move and undo on the same editor grid.
    page.select_option('#beObject', '1')
    click('CW')
    rotated, _ = save()
    assert rotated['model']['mask'] == first['model']['mask']
    assert rotated['model']['phases'][1] == first['model']['phases'][1]
    assert rotated['model']['phases'][0] != first['model']['phases'][0]
    click('Undo')
    page.select_option('#beObject', '0')
    click('MoveTool')
    page.keyboard.press('ArrowRight')
    shifted, _ = save()
    assert shifted['model']['mask'] != first['model']['mask']
    click('Undo')
    choose('tool', 'grating')
    assert save()[0]['model']['mask'] == first['model']['mask']
    pad = page.locator('#bePad')
    pad.evaluate("c => c.scrollIntoView({block:'center'})")
    box = pad.bounding_box()
    x, y = box['x'], box['y']
    w, h = box['width'], box['height']
    page.mouse.move(x + .16*w, y + .55*h)
    page.mouse.down()
    page.mouse.move(x + .84*w, y + .49*h, steps=5)
    page.mouse.up()
    drawn, data = save()
    assert drawn['model']['mask'] != first['model']['mask']
    click('Undo')
    assert save()[0]['model']['mask'] == first['model']['mask']
    click('Redo')
    assert save()[0]['model']['mask'] == drawn['model']['mask']
    choose('motif', 'blank')
    choose('nn', 0)
    choose('step', 1)
    slider('angleB', 13)
    click('Files')
    with page.expect_file_chooser() as chooser:
        click('Read')
    chooser.value.set_files(dict(name='experiment.json', mimeType='application/json', buffer=data))
    page.wait_for_selector('#beMenu', state='hidden')
    page.wait_for_function("""document.querySelector('#beLayers [data-nn="2"]').getAttribute('aria-pressed')==='true'""")
    restored = save()[0]
    assert restored['cfg'] == drawn['cfg']
    assert restored['cfg']['angleB'] == -22 and restored['cfg']['switchTime'] == 210
    assert restored['model']['mask'] == drawn['model']['mask']
    assert len(restored['model']['phases']) == 2
    assert restored['model']['phases'] == drawn['model']['phases']
    click('Next')
    inspect()
    choose('switch', 1)
    choose('part', 1)
    assert '-22°' in page.inner_text('#beLabel')
    choose('part', 0)
    click('Waves')
    click('Waves')
    click('Next')
    inspect()
    click('Straight')
    finish('成功')
    assert page.locator('#beScores tr').last.locator('td').nth(1).inner_text() == '0.0°'
    click('Demo')
    finish('失敗')
    assert page.locator('#beScores tr').last.locator('td').nth(1).inner_text() == '35.0°'
    initial = save()[0]['model']
    learn('成功')
    learned = save()[0]['model']
    assert learned['mask'] == initial['mask']
    assert learned['phases'] != initial['phases']
    with page.expect_download() as download:
        click('Csv')
    with download.value.path().open(encoding='utf-8-sig') as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == 241
    assert all(float(row['time_s']) == 2.5*i for i, row in enumerate(rows))
    assert all(row['beam'] == ('A' if i < 120 else 'B') for i, row in enumerate(rows))
    assert float(rows[120]['angle_deg']) == 40
    with (LAB/'external-results.csv').open(encoding='utf8') as f:
        expected = next(r for r in csv.DictReader(f) if r['case'] == 'change_angle'
                        and r['stage'] == 'after' and r['initial_mask'] == 'discs' and r['phase_layers'] == '2')
    for row, stage in [(rows[120], 'A'), (rows[240], 'B')]:
        for coord in 'xyz':
            for key, unit in [(coord, 'mm'), ('v' + coord, 'mm_s')]:
                value = float(row[f'{key}_{unit}'])
                ref = float(expected[f'{key}_{stage}_{unit}'])
                assert abs(value - ref) < 1e-5, (stage, key, ref, value)
    click('Reset')
    finish('失敗')
    click('Same')
    finish('失敗')
    learn('失敗')
    assert '0.0°' in page.inner_text('#beScores')
    click('Tune')
    slider('wattsA', 0)
    slider('wattsB', 0)
    choose('step', 2)
    finish('静止')
    assert page.locator('#beFit').is_disabled()
    click('Exit')
    assert not lab.is_visible()
    if linked:
        assert js('editor.get()') == original
        click('Open')
        choose('step', 0)
        choose('motif', 'ring')
        choose('nn', 2)
        click('Files')
        click('Adopt')
        updated = js('editor.get()')
        assert updated['mask'] == first['model']['mask'] and len(updated['phases']) == 2
        page.click('#undo')
        assert js('editor.get()') == original
    assert not errors, errors[:2]
    print('PASS', 'Studio' if linked else 'Wave Lab', page.viewport_size,
          'external editor, JSON, straight and switched flight, learning, failed control and CSV', flush=True)


if __name__ == '__main__':
    with sync_playwright() as pw:
        b = browser(pw)
        try:
            p = b.new_page(viewport=dict(width=1280, height=800), accept_downloads=True)
            errors = []
            p.on('pageerror', lambda e: errors.append(str(e)))
            p.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
            p.goto((LAB/'LUNA60-WaveLab.html').as_uri())
            exercise(p, errors, False)
            p.close()
            p, errors = load(b, 390, 844)
            exercise(p, errors, True)
            p.close()
        finally:
            b.close()
