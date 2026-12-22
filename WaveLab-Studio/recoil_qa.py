"""Check the linked lab from the flight game. Also try the standalone version."""
from qa import browser,load,sync_playwright,home
import csv

def check(p,errors,w,h):
    js=p.evaluate
    p.set_viewport_size(dict(width=w,height=h))
    p.click('#goLab')
    p.click('#toWave')
    def click(key):
        p.click('#'+key)
    def inspect():
        overflow=js("""[...document.querySelectorAll(
         '#rcLab,#rcStage,.rcGrid,.rcStrip,.rcFields,.rcControls,#rcTiles,.rcStats,#rcEntry'
        )].filter(x=>x.scrollWidth>x.clientWidth+1).map(x=>x.id||x.className)""")
        assert not overflow,overflow
        assert not errors,errors[:2]
        assert 'NaN' not in p.inner_text('#rcLab')
    def read():
        return p.inner_text('#rcRead')
    assert js("""[...document.querySelectorAll('.viewbuttons button,#rcEntry button')].every(x=>{
      const r=x.getBoundingClientRect();
      return x.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    })""")
    original=js("editor.get()")
    click('rcDirectory')
    assert p.get_attribute('#rcDirectory','aria-pressed')=='false'
    click('rcDirectory')
    click('rcOpen')
    inspect()
    assert p.locator('[data-rcpattern]').count()==12
    click('rcDemo')
    assert '17.80°' in read(),read()
    click('rcFit')
    p.wait_for_function("document.getElementById('rcRead').textContent.includes('3.93°')")
    assert '直進成功' in read() and '7.452 mm' in read()
    inspect()
    p.select_option('#rcCut','200')
    assert '4.140 mm' in read(), read()
    with p.expect_download() as data:
        click('rcSave')
    with data.value.path().open(encoding='utf8') as f:
        rows=list(csv.DictReader(f))
    assert len(rows)==241 and float(rows[80]['fz_nN'])==0
    assert rows[80]['vz_mm_s']==rows[-1]['vz_mm_s']
    p.select_option('#rcCut','600')
    p.select_option('#rcSpin','.3')
    assert '90.21°' in read() and '角度超過' in read()
    p.select_option('#rcPower','0')
    assert p.locator('#rcFit').is_disabled() and '静止' in read()
    click('rcDone')
    assert js('editor.get()')==original
    click('rcOpen')
    p.click('[data-rcpattern="steerPlus"]')
    p.click('[data-rclayers="2"]')
    click('rcSolid')
    click('rcSolid')
    p.click('[data-rcmode="1"]')
    inspect()
    assert '5.77%' in read(),read()
    click('rcGo')
    inspect()
    assert '17.80°' in read()
    click('rcAdopt')
    model=js('editor.get()')
    assert model['pattern']=='steerPlus' and len(model['phases'])==2
    assert js("document.querySelector('#stage #viewer canvas')!==null")
    click('undo')
    assert js('editor.get()')==original
    assert not errors,errors[:2]
    print('PASS',w,h,'wave direction controls, layers, angular chart, training, coasting, spin, CSV and undo',flush=True)

with sync_playwright() as pw:
    b=browser(pw)
    try:
        for size in [(390,844),(1280,800),(740,360),(320,640)]:
            p,errors=load(b,*size)
            check(p,errors,*size)
            p.close()
        p=b.new_page(viewport=dict(width=390,height=844))
        p.goto((home.parent/'WaveLab-AL/legacy/WaveLab/LUNA60-WaveLab.html').as_uri())
        p.click('#rcOpen')
        p.click('[data-rcpattern="fresnel"]')
        assert '6.50%' in p.inner_text('#rcRead')
        p.keyboard.press('Escape')
        p.click('#setup')
        p.select_option('#medium','40')
        p.click('#apply')
        p.click('#rcOpen')
        assert p.locator('[data-rcmode="2"]').is_disabled()
        p.click('#rcDemo')
        assert '17.80°' in p.inner_text('#rcRead')
        print('PASS standalone gallery and acoustic mode guard')
    finally:
        b.close()
