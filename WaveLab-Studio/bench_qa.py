"""Offline checks for the 360° illuminator and the rigid-motion experiment."""
import csv
import math
import re
from qa import home, browser, load, sync_playwright

LAB = home.parent / 'WaveLab-AL/legacy/WaveLab'


def number(text):
    return [float(n) for n in re.findall(r'[+\-]?\d+(?:\.\d+)?', text.replace('−', '-'))]


def exercise(page, errors, linked):
    page.set_default_timeout(18000)
    lab = page.locator('#beLab')

    def item(label):
        return page.locator('#be' + label)

    def choice(group, value):
        lab.locator(f'[data-{group}="{value}"]').click()

    def seek(key, value):
        item(key).evaluate("""(el,v) => {
          el.value=v; for(const type of ['input','change'])
            el.dispatchEvent(new Event(type,{bubbles:true}));
        }""", value)

    def inspect():
        assert not errors, errors[:2]
        assert not re.search(r'NaN|undefined|Infinity', lab.inner_text())
        outside = lab.evaluate("""root=>[root,...root.querySelectorAll(
          '#beGrid,#beNav,#beVisual,#beControls,#beSettings,#beFaceA,#beCatalog,#beMotion'
        )].filter(x=>x.clientWidth>0 && x.scrollWidth>x.clientWidth+2).map(x=>x.id)""")
        assert not outside, outside

    def motion(move, rotate):
        item('Details').click()
        item('Motion').wait_for(state='visible')
        item('Move').set_checked(move)
        item('Rotate').set_checked(rotate)
        item('ApplyMotion').click()
        item('Motion').wait_for(state='hidden')
        seek('Time', 240)
        for key, active in [('Mov', move), ('Rot', rotate)]:
            assert ('ON' if active else 'OFF') in item(key).inner_text()
        inspect()

    def trace():
        with page.expect_download() as d:
            item('BenchCsv').click()
        with d.value.path().open(encoding='utf-8-sig') as f:
            rows = list(csv.DictReader(f))
        assert len(rows) == 241
        assert all(float(row['t_s']) == 2.5*i for i, row in enumerate(rows))
        assert all(math.isfinite(float(row[k])) for k in ('x_mm','y_mm','z_mm') for row in rows)
        return rows

    if linked:
        page.click('#goLab')
        page.click('#toWave')
        original = page.evaluate('editor.get()')
        item('Open').click()
    lab.wait_for(state='visible')
    assert lab.locator('#beScene canvas').count() >= 1
    choice('step', 1)
    choice('switch', 1)
    # Buttons, numeric controls, compass gesture and slider all operate on
    # the same beam. A and B must still be independently adjustable.
    choice('snap', 'A180')
    assert float(item('angleA').input_value()) == 180
    assert '裏面' in item('FaceA').inner_text()
    for a, face in [(0,'表面'), (90,'真横'), (-120,'裏面'), (360,'表面')]:
        item('angleA').fill(str(a))
        item('angleA').press('Tab')
        assert face in item('FaceA').inner_text(), (a, item('FaceA').inner_text())
        if abs(a) == 90:
            assert re.search(r'\b0(?:\.0+)?\s*W', item('FaceA').inner_text())
    seek('ArcA', 325)
    assert float(item('angleA').input_value()) == 325
    assert '表面' in item('FaceA').inner_text()
    cursor = lab.locator('svg[data-compass="A"]')
    cursor.scroll_into_view_if_needed()
    box = cursor.bounding_box()
    loc = lambda u,v: (box['x']+box['width']*u, box['y']+box['height']*v)
    page.mouse.move(*loc(.5,.15))
    page.mouse.down()
    page.mouse.move(*loc(.85,.5), steps=4)
    page.mouse.up()
    assert abs(abs(float(item('angleA').input_value()))-90) <= 2
    choice('snap', 'A180')
    seek('angleB', -135)
    choice('part', 1)
    assert '裏面' in item('FaceB').inner_text()
    assert '-135°' in item('Label').inner_text()
    assert float(item('angleA').input_value()) == 180
    inspect()

    # Clamping removes motion; it should not erase the incident force.
    choice('switch', 0)
    choice('step', 3)
    assert '裏面' in item('Relative').inner_text()
    assert [n.strip() for n in item('Nodes').locator('button').all_inner_texts()] == ['層 2','層 1','格子']
    choice('node',2)
    assert '格子' in item('ProbeInfo').inner_text()
    assert 'OFF' in item('Mov').inner_text()
    assert 'OFF' in item('Rot').inner_text()
    seek('Time', 240)
    assert any(abs(x)>0 for x in number(item('Force').inner_text()))
    for key in ['Position','Attitude']:
        assert not any(number(item(key).inner_text())), item(key).inner_text()
    for name in ('slice', 'layers', 'full'):
        choice('section', name)
        inspect()
    for camera in ('top','bottom','front','back','left','right'):
        item('View').select_option(camera)
    item('Keys').click()
    item('Shortcuts').wait_for(state='visible')
    choice('dismiss','Shortcuts')
    motion(True, False)
    rows = trace()
    assert float(rows[-1]['z_mm']) < 0 and float(rows[-1]['fz_nN']) < 0
    assert rows[-1]['move'] == '1' and rows[-1]['rotate'] == '0'
    assert all(float(row['theta_x_deg']) == 0 for row in rows)

    # Reproduce a saved successful design, then test an asymmetrical
    # aperture with torque and compare the trajectory against the Node CSV.
    item('Gallery').click()
    item('Catalog').wait_for(state='visible')
    inspect()
    choice('winner','twinSlit')
    item('Catalog').wait_for(state='hidden')
    motion(True, False)
    assert '成功' in item('Judgment').inner_text()
    assert '0.08°' in item('Judgment').inner_text()
    assert '対向する弧' in item('NearTitle').inner_text()
    rows = trace()
    assert abs(float(rows[-1]['z_mm']) - 94.56374326) < 1e-4

    # The same learned geometry changes from pass to fail when the torque
    # can rotate the object; no preset success label should override this.
    motion(True, True)
    assert '失敗' in item('Judgment').inner_text()
    assert '9.21°' in item('Judgment').inner_text()
    item('TurnDemo').click()
    seek('Time', 240)
    inspect()
    for k in ['Mov','Rot']:
        assert 'ON' in item(k).inner_text()
    for k in ['Position','Torque','Attitude']:
        assert any(abs(x)>0 for x in number(item(k).inner_text()))
    assert [n.strip() for n in item('Nodes').locator('button').all_inner_texts()] == ['格子','層 1','層 2']
    rows = trace()
    assert rows[-1]['move'] == rows[-1]['rotate'] == '1'
    with (LAB/'bench-motion-results.csv').open(encoding='utf8') as f:
        ref = next(row for row in csv.DictReader(f) if row['experiment']=='coupled')
    for key, field in [('x_mm','final_x_mm'),('y_mm','final_y_mm'),('z_mm','final_z_mm'),
                       ('theta_x_deg','final_theta_X_deg'), ('torque_x_nNmm','final_torque_X_nN_mm'),
                       ('omega_x_deg_s','final_omega_X_deg_s'),('intercepted_W','final_intercepted_W')]:
        assert abs(float(rows[-1][key])-float(ref[field])) < 1e-4, (key, rows[-1], ref)
    motion(False, True)
    rows = trace()
    assert all(all(float(row[k])==0 for k in ('x_mm','y_mm','z_mm')) for row in rows)
    assert abs(float(rows[-1]['theta_x_deg'])-float(ref['final_theta_X_deg'])) < 1e-4
    motion(False, False)
    choice('step', 1)
    choice('snap','A270')
    choice('step', 3)
    assert '照射なし' in item('Relative').inner_text()
    assert all(v==0 for v in number(item('Force').inner_text()))
    assert '真横' in item('Tip').inner_text()
    motion(True, False)
    assert '失敗' in item('Judgment').inner_text()
    item('Exit').click()
    assert not lab.is_visible() and not errors, errors[:2]
    if linked:
        assert page.evaluate('editor.get()') == original
    print('PASS', 'Studio' if linked else 'External', page.viewport_size,
          '360° front/rear/grazing, sections, flags, learned preset and X torque', flush=True)


if __name__ == '__main__':
    with sync_playwright() as pw:
        b = browser(pw)
        try:
            p = b.new_page(viewport=dict(width=1280, height=800), accept_downloads=True)
            errors = []
            p.on('pageerror', lambda e: errors.append(str(e)))
            p.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
            p.goto((LAB/'LUNA60-External.html').as_uri())
            exercise(p, errors, False)
            p.close()
            p, errors = load(b, 390, 844)
            exercise(p, errors, True)
            p.close()
        finally:
            b.close()
