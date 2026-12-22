"""Exercise the offline Evolution Lab, both stored and live training."""
import csv, json, os
from pathlib import Path
from tempfile import TemporaryDirectory
from qa_voyage import sync_playwright, CHROME, APP, Checks


def exercise(p,w):
    c=Checks(p,w<760)
    click,sel,read=c.click,p.select_option,c.text
    def end():
        p.locator('#evSeek').press('End')
        c.pressed('#evPlay',False)
        c.fits()
    def download(key):
        with p.expect_download() as event:
            click('#ev'+key)
        return event.value.path()
    p.goto(APP.as_uri())
    click('#evoStart')
    c.fits()
    assert '四角錐' in read('#evName') and '全10周を維持' in read('#evOutcome')
    if w in (1360,390):
        click('#evEvolve')
        c.pressed('#evEvolve')
        p.wait_for_function("Number(document.querySelector('#evGen').value)>=3")
        click('#evEvolve')
        c.pressed('#evEvolve',False)
        p.locator('#evGen').press('End')
        assert p.input_value('#evPick')=='364'
        click('#evParents button:first-child')
        assert p.input_value('#evPick')=='355'
        p.locator('#evGen').press('End')
        sel('#evRate','4')
        click('#evPlay')
        p.wait_for_function("Number(document.querySelector('#evSeek').value)>10")
        click('#evPlay')
        c.pressed('#evPlay',False)
    click('#evOrbit')
    assert p.is_visible('#evGlobe')
    end()
    assert read('#evValue')=='477 km'
    sel('#evSign','1')
    assert '0.342' in read('#evOutcome')
    click('#evJump')
    assert '離脱' in read('#evBadge')
    end()
    assert p.input_value('#evSeek')=='7200'
    sel('#evLine','earth')
    assert '平板' in read('#evName')
    if w==1360:
        sel('#evLaps','100')
        assert '10.424' in read('#evOutcome')
        end()
        sel('#evLaps','10')
    sel('#evCase','plus')
    assert '離脱' in read('#evOutcome')
    for stage in ('1','2','3','4','5'):
        sel('#evStage',stage)
        end()
        assert p.is_visible('#evCanvas') and p.input_value('#evSeek')=='300'
    assert '最大傾き' in read('#evOutcome')
    click('#evHome')
    sel('#evLine','sunBody')
    sel('#evStage','orbit')
    assert '2.656' in read('#evOutcome')
    sel('#evMode','fixed')
    assert '1.121' in read('#evOutcome')
    sel('#evMode','material')
    click('#evDetail summary')
    sel('#evAblation','memoryOff')
    assert '通常' in read('#evKey')
    sel('#evAblation','frozen')
    with download('Data').open(encoding='utf8') as f:
        rows=list(csv.DictReader(f))
    assert len(rows)==7201 and rows[-1]['ablation']=='frozen'
    assert abs(float(rows[-1]['action'])-float(rows[0]['action']))<1e-10
    click('#evTrials summary')
    assert p.locator('#evTable table').count()==2
    c.fits()
    click('#evPin')
    click('#evPins button')
    assert p.input_value('#evLine')=='pin'
    member=download('Genome')
    click('#evNew')
    sel('#evCount','1')
    click('#evRun')
    p.wait_for_function("document.querySelector('#evLine').value==='local'")
    assert '28飛行' in read('#evProgress')
    first=json.loads(download('Save').read_text(encoding='utf8'))
    assert len(first['entries'])==14
    p.reload()
    click('#evoStart')
    click('#evNew')
    sel('#evCount','1')
    click('#evResume')
    p.wait_for_function("document.querySelector('#evGen').max==='2'")
    saved=download('Save')
    later=json.loads(saved.read_text(encoding='utf8'))
    assert later['entries'][:14]==first['entries'] and len(later['entries'])==28
    sel('#evCount','100')
    click('#evResume')
    click('#evStop')
    assert p.is_disabled('#evStop')
    p.once('dialog',lambda d:d.accept())
    p.set_input_files('#evFile',saved)
    p.wait_for_function("document.querySelector('#evProgress').textContent.includes('読み込みました')")
    p.set_input_files('#evFile',member)
    p.wait_for_function("document.querySelector('#evLine').value==='pin'")
    c.fits()
    click('#evBack')
    p.wait_for_selector('#earthRoute')
    print('PASS',w,'generation, presets, controls, CSV, orbit, 6DOF, worker, restart, restore',flush=True)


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
