"""End-to-end exercise of the offline optical navigation experiments."""
import csv, os
from pathlib import Path
from tempfile import TemporaryDirectory
from qa_voyage import sync_playwright, CHROME, APP, Checks


def exercise(p,w):
    c=Checks(p,w<760)
    click,sel,read=c.click,p.select_option,c.text
    def finish():
        p.locator('#nvSeek').press('End')
        c.pressed('#nvPlay',False)
        c.fits()
    def download(n):
        with p.expect_download() as event:
            click('#nvExport')
        with event.value.path().open(encoding='utf8') as f:
            table=list(csv.DictReader(f))
        assert len(table)==n and table[-1]['stage']==p.input_value('#nvStage')
        assert float(table[0]['t_s'])==0 and float(table[-1]['t_s'])>0
        return table
    def photo(label):
        if os.getenv('LOOM_QA_OUTPUT'):
            p.wait_for_timeout(130)
            p.screenshot(path=Path(os.environ['LOOM_QA_OUTPUT'])/f'nav-{label}-{w}.jpg')
    p.goto(APP.as_uri())
    click('#navStart')
    c.fits()
    assert '5.14 mm' in read('#nvTable')
    click('#nvStep')
    assert p.input_value('#nvSeek')=='60'
    click('#nvResults summary')
    assert '83 ／ 90' in read('#nvArchive')
    click('#nvResults summary')
    sel('#nvExample','0')
    p.wait_for_function("Number(document.querySelector('#nvSeek').value)>=2")
    click('#nvPlay')
    c.pressed('#nvPlay',False)
    assert '615' in read('#nvSeed') and p.input_value('#nvStage')=='memory'
    finish()
    assert '4.87 mm' in read('#nvTable')
    photo('memory')
    rows=download(121)
    assert rows[0]['seed']=='615' and rows[60]['action'] and rows[-1]['vHat_mmps']
    sel('#nvExample','1')
    finish()
    assert '5.27 mm' in read('#nvTable') and '再進入' in read('#nvBadge')
    sel('#nvImpulse','0.015')
    assert read('#nvTable tbody tr:nth-child(3) td:last-child')=='達成'
    sel('#nvTest','uniform')
    assert '識別不能' in read('#nvSub')
    sel('#nvShape','ring')
    sel('#nvTau','90')
    finish()
    click('#nvNext')
    finish()
    photo('array')
    assert p.input_value('#nvStage')=='array' and '7.84 cm' in p.text_content('#nvArchive')
    sel('#nvDetector','cube')
    assert '推定不可' in read('#nvValue')
    sel('#nvTest','multi')
    assert 'cm' in read('#nvValue')
    sel('#nvTest','uniform')
    assert '情報不足' in read('#nvBadge')
    rows=download(121)
    assert rows[1]['one_cm']==rows[1]['cube_cm']==rows[1]['pair_cm']==''
    sel('#nvExample','7')
    finish()
    assert p.input_value('#nvLaps')=='1' and '許容内' in read('#nvBadge')
    sel('#nvLaps','10')
    click('#nvStep')
    assert p.input_value('#nvSeek')=='720'
    finish()
    assert '36.20 m' in read('#nvTable')
    click('#nvNext')
    finish()
    assert '4,324 km' in read('#nvTable') and '14 / 16' in p.text_content('#nvArchive')
    photo('sun')
    rows=download(7201)
    assert rows[-1]['Sign']=='-1' and float(rows[-1]['error_m'])>0
    sel('#nvBias','1')
    assert read('#nvTable tbody tr:first-child td:last-child')=='未達成'
    sel('#nvExample','10')
    finish()
    assert '443,793 km' in read('#nvTable')
    click('#nvHome')
    click('#nvMore summary')
    assert '未知量' in read('#nvInfo')
    c.fits()
    click('#nvNext')
    assert p.input_value('#nvStage')=='map'
    click('#nvSeed')
    assert '604' in read('#nvSeed')
    click('#nvBack')
    p.wait_for_selector('#earthRoute')
    print('PASS',w,'5 stages, examples, scores, outages, orbit limits, 3 CSV and navigation',flush=True)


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
