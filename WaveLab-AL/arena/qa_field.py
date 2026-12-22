"""Offline UI regression for the single-body field experiment and the bench."""
import csv, os
from pathlib import Path
from tempfile import TemporaryDirectory
from qa_voyage import sync_playwright, CHROME, APP, Checks


def exercise(p, w):
    c=Checks(p,w<760)
    click,sel,read=c.click,p.select_option,c.text
    p.goto(APP.as_uri())
    click('#fieldStart')
    c.fits()
    assert p.input_value('#fdDesign')=='lens' and p.input_value('#fdPolicy')=='fixed'
    assert '1.51 → 1.51' in read('#fdScore')
    click('#fdTrain')
    assert '1.51 → 0.22' in read('#fdScore') and p.input_value('#fdPolicy')=='sense'
    for mode in ['wave','sensors','intensity']:
        sel('#fdMode',mode)
        p.wait_for_timeout(120)
        assert '1.51 → 0.22' in read('#fdScore')
    sel('#fdRate','180')
    click('#fdPlay')
    p.wait_for_function("Number(document.querySelector('#fdSeek').value)>=12")
    click('#fdPlay')
    assert p.get_attribute('#fdPlay','aria-pressed')=='false'
    k=p.input_value('#fdSeek')
    click('#fdProbe')
    c.fits()
    sel('#wiRate','0.05')
    click('#waveBack')
    assert p.input_value('#fdSeek')==k and p.input_value('#fdPolicy')=='sense'
    sel('#fdScenario','shock')
    p.locator('#fdSeek').press('End')
    assert '17.88 mm' in read('#fdScore') and read('#fdStatus')=='未達成'
    sel('#fdPolicy','aid')
    assert '2.91 mm' in read('#fdScore') and read('#fdStatus')=='達成'
    with p.expect_download() as event:
        click('#fdCSV')
    with event.value.path().open(encoding='utf8') as f:
        table=list(csv.DictReader(f))
    assert len(table)==121 and table[-1]['time_s']=='1800' and table[-1]['policy']=='aid'
    click('#fdBench summary')
    assert p.locator('#fdResults tbody tr').count()==7
    assert '78' in read('#fdResults tbody tr:nth-child(2)')
    c.fits()
    click('[data-design="learned"]')
    assert p.input_value('#fdDesign')=='learned' and p.input_value('#fdPolicy')=='fixed'
    click('#fdTrain')
    sel('#fdScenario','outer')
    click('#fdNext')
    assert '604' in read('#fdSeed')
    c.fits()
    for design in ['flat','ring','blaze','wave','random','learned']:
        sel('#fdDesign',design)
        click('#fdTrain')
        c.fits()
    sel('#fdScenario','delay')
    for policy in ['best','oracle','sense','fixed']:
        sel('#fdPolicy',policy)
        c.fits()
    sel('#fdScenario','vary')
    sel('#fdPolicy','sense')
    p.locator('#fdSeek').press('End')
    if os.getenv('LOOM_QA_OUTPUT'):
        p.wait_for_timeout(200)
        p.screenshot(path=Path(os.environ['LOOM_QA_OUTPUT'])/f'flight-field-{w}.jpg')
    click('#fdBack')
    p.wait_for_selector('#earthRoute')
    print('PASS',w,'7 shapes, learning, playback, impulse, measurements, volume, CSV, resume',flush=True)


if __name__=='__main__':
    with sync_playwright() as pw, TemporaryDirectory() as tmp:
        b=pw.chromium.launch(executable_path=str(CHROME) if CHROME.is_file() else None,
                             args=['--enable-unsafe-swiftshader'],downloads_path=tmp)
        try:
            for w,h in [(1360,840),(390,844),(320,640),(844,390)]:
                errors=[]
                p=b.new_page(offline=True,viewport={'width':w,'height':h},is_mobile=w<760,has_touch=w<760)
                p.set_default_timeout(15000)
                p.on('pageerror',lambda e:errors.append(str(e)))
                p.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
                p.on('request',lambda r:errors.append(r.url) if r.url.startswith(('https:','http:')) else None)
                try:
                    exercise(p,w)
                finally:
                    p.close()
                    assert not errors,errors
        finally:
            b.close()
