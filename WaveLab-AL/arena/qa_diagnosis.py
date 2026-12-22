"""End-to-end test for the draft -> deploy -> diagnose -> train workflow."""
import csv
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from qa_loom import APP, CHROME, sync_playwright


def exercise(p, mobile):
    click = p.tap if mobile else p.click
    def snap(label):
        path = os.environ.get('LOOM_QA_OUTPUT')
        if path:
            p.wait_for_timeout(200)
            p.screenshot(path=Path(path)/('diag-'+label+('-mobile' if mobile else '')+'.jpg'),quality=89)
    def deploy(button='#lmLaunch'):
        click(button)
        p.wait_for_selector('#lfOrbit')
        click('#lfShort')
        p.locator('#lfScrub').press('End')
        p.wait_for_function("document.getElementById('lfOrbit').dataset.frame==='120'")
        return p.locator('#lfOrbit').evaluate('c=>({...c.dataset})')

    def room():
        p.wait_for_selector('#lt:visible')
        assert p.input_value('#ltMethod')=='fit'
        assert p.input_value('#ltTrials')=='3000'
        assert p.input_value('#ltChecks')=='64'
        assert p.locator('#ltCards input:checked').count()==1

    def train(seed,n):
        p.fill('#ltSeed',str(seed))
        p.select_option('#ltTrials',str(n))
        click('#ltTrain')
        p.wait_for_function('!LoomJobs.state.designs.some(i=>i.job)',timeout=180000)
        assert not p.evaluate('LoomJobs.state.designs.map(i=>i.error).filter(Boolean)'),p.inner_text('#ltCards')
        r = p.evaluate("LoomJobs.state.designs.find(i=>i.selected).runs.at(-1)")
        assert r['fit']['samples']==n and r['fit']['candidates']==n//3
        assert r['holdout']==64 and r['stage']=='earth'
        assert r['after']['total']==r['before']['total']==64
        assert r['total']==n+128
        assert r['beforeDesign']['edges']==r['design']['edges']
        return r

    p.goto(APP.as_uri())
    click('#loomStart')
    # Reconstruct the two source views, then try a length-preserving edit.
    design=p.evaluate("""() => {
      const d=LoomModel.shape('blank');d.name='custom';
      d.points=[[0,0,0],[2,0,-3],[4,0,0],[2,0,3],[-2,0,3],[-4,0,0],[-2,0,-3]];
      d.edges=Array.from({length:6},(_,i)=>[0,i+1]);
      LoomModel.orient(d,[90,0,359]);return d
    }""")
    def load(d):
        click('#lmFile')
        p.set_input_files('#lmInput',dict(name='star.json',mimeType='application/json',buffer=json.dumps(d).encode()))
        p.wait_for_selector('#lmLibrary',state='hidden')
    load(design)
    click('#lmQueueAdd')
    snap('editor')
    assert p.locator('#lm').evaluate('e=>e.scrollWidth<=e.clientWidth+1')
    assert deploy()['failed']=='1'
    snap('flight')
    click('#lfDiagnose')
    p.wait_for_selector('#ldCanvas')
    click('#ldJump')
    assert p.input_value('#ldScrub')=='120'
    assert '406.5' in p.inner_text('#ldDistance'),p.inner_text('#ldDistance')
    assert p.inner_text('#ldTaut').startswith('張力あり　0'),p.inner_text('#ldTaut')
    snap('fail')
    for layer in ('gravity','centrifugal','tidal','coriolis','tension','displacement','velocity','net'):
        p.select_option('#ldLayer',layer)
        assert 'NaN' not in p.inner_text('#ld')
    p.select_option('#ldBead','0')
    assert p.locator('#ld').get_attribute('data-bead')=='0'
    click('#ldStart')
    click('#ldPlay')
    p.wait_for_function('document.getElementById("ld").dataset.frame>0')
    click('#ldEdit')
    click('[data-align=face]')
    assert deploy()['failed']=='1'
    click('#lfDiagnose')
    click('#ldJump')
    assert p.input_value('#ldScrub')=='77'
    snap('face')
    click('#ldLearn')
    room()
    snap('train')
    assert p.locator('#ltCards article').count()==2
    n=60 if mobile else 3000
    original=train(604,n)
    print('star',n,original['before']['passed'],original['after']['passed'],flush=True)
    assert not original['after']['passed']
    snap('results')
    with p.expect_download() as doc:
        click('#ltSamples')
    with doc.value.path().open(encoding='utf8',newline='') as stream:
        rows=list(csv.DictReader(stream))
    assert len(rows)==n
    assert sum(int(r['passed']) for r in rows)==original['fit']['passed']
    assert sum(int(r['guided']) for r in rows)==original['fit']['guided']*3
    for btn in ('#ltBefore','#ltAfter'):
        click(btn)
        p.wait_for_selector('#ld')
        assert '超過' in p.inner_text('#ldVerdict')
        assert '試験室' in p.inner_text('#ldClose')
        click('#ldClose')
    click('#ltBack')
    assert p.evaluate('LoomJobs.state.designs[0].original')==design
    def preset(name):
        return json.loads((APP.parent/('Tether-Star7-'+name+'.json')).read_text(encoding='utf8'))
    # Same chord lengths, rotate the four diagonal arms within the design plane.
    load(preset('Upright'))
    assert deploy()['passed']=='1'
    click('#lfDiagnose')
    click('#ldJump')
    assert '基準内' in p.inner_text('#ldVerdict')
    assert '267.9' in p.inner_text('#ldDistance')
    snap('pass')
    p.keyboard.press('Escape')
    assert p.locator('#lfOrbit').is_visible() and not p.locator('#ld').count()
    click('#lfBack')
    assert p.locator('#lmLaunch').is_visible()
    assert p.evaluate('LoomJobs.state.designs.length')==2
    click('[data-align=face]')
    click('#lmFit')
    room()
    corrected=train(604,n)
    print('corrected',n,corrected['before']['passed'],corrected['after']['passed'],flush=True)
    if not mobile:
        assert corrected['after']['passed']==64
        for a,b in zip(corrected['design']['points'],preset('Trained')['points']):
            assert max(abs(x-y) for x,y in zip(a,b)) < 1e-8
    assert corrected['fit']['priorSamples']==0
    p.reload()
    click('#loomStart')
    click('#lmTrials')
    assert not p.locator('#ltSamples').count()
    click('[data-stage=earth]')
    p.select_option('#ltMethod','fit')
    continued=train(605,60)
    assert continued['fit']['priorSamples']==n
    assert continued['fit']['model']['samples']==n+60
    assert p.evaluate('LoomJobs.state.designs.at(-1).runs[0]')==corrected
    assert p.evaluate('LoomJobs.state.designs.length')==3
    deploy('#ltEarth')
    click('#lfEdit')
    p.select_option('#lmWorld','sun')
    assert '太陽' in p.inner_text('#lmLaunch')
    deploy()
    click('#lfDiagnose')
    assert '太陽' in p.inner_text('#ldName')
    click('#ldClose')
    click('#lfBack')
    assert p.input_value('#lmWorld')=='sun'
    for key,verdict in [('Front','failed'),('Trained','passed')]:
        load(preset(key))
        assert p.input_value('#lmWorld')=='earth'
        assert deploy()[verdict]=='1'
        click('#lfBack')


def main():
    with sync_playwright() as pw, TemporaryDirectory() as tmp:
        b=pw.chromium.launch(executable_path=str(CHROME) if CHROME.is_file() else None,
                             args=['--enable-unsafe-swiftshader'],downloads_path=tmp)
        try:
            for mobile in (False,True):
                p=b.new_page(offline=True,viewport=dict(width=390,height=844) if mobile else dict(width=1360,height=860),
                             has_touch=mobile,is_mobile=mobile)
                p.set_default_timeout(15000)
                errors=[]
                p.on('pageerror',lambda e:errors.append(str(e)))
                p.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
                p.on('request',lambda r:errors.append(r.url) if r.url.startswith(('http:','https:')) else None)
                try:
                    exercise(p,mobile)
                finally:
                    p.close()
                    assert not errors,errors
                print('PASS', 'touch' if mobile else 'desktop','deploy, force diagnosis, training, CSV and refit')
        finally:
            b.close()


if __name__=='__main__':
    main()
