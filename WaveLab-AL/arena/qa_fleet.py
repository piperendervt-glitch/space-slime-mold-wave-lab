"""Exercise both 32-entry deployments with actual evolution and solver workers."""
import csv
import io
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
from qa_loom import APP, CHROME


def exercise(p):
    p.goto(APP.as_uri())
    p.click('#loomStart')
    # Use the same model and queue as the "試験に追加" command. The per-button
    # shape and arbitrary edits are checked separately in qa_loom and qa_trials.
    p.evaluate("""() => {
        for(let n=0;n<32;n++){
            const d=LoomModel.shape(['line','triangle','square','cube'][n%4]);
            LoomModel.orient(d,[(51+13*n)%360,(33+17*n)%360,(48+23*n)%360]);
            LoomJobs.add(d);
        }
    }""")
    p.click('#lmTrials')
    assert p.locator('#ltCards article').count()==32
    p.select_option('#ltMethod','shape')
    p.click('#ltTrain')
    p.wait_for_function('!LoomJobs.state.designs.some(i=>i.job)',timeout=270000)
    assert p.evaluate('''!LoomJobs.state.volatile && LoomJobs.state.designs.every(i=>
        i.runs.length===1 && i.runs[0].stage==='basic' && i.runs[0].total===92)''')
    print('32 x (60 + 16 + 16) complete', flush=True)
    for world in ['Earth','Sun']:
        p.click('#lt'+world)
        p.wait_for_selector('#lfOrbit')
        p.locator('#lfScrub').press('End')
        p.wait_for_function("document.getElementById('lfOrbit').dataset.frame==='1440'")
        assert p.evaluate("LoomJobs.state.designs.every(i=>!!i.results['"+world.lower()+"'].full)")
        p.click('#lfShort')
        p.locator('#lfScrub').press('End')
        p.wait_for_function("document.getElementById('lfOrbit').dataset.frame==='120'")
        data=p.locator('#lfOrbit').evaluate('c=>({...c.dataset})')
        assert int(data['passed'])+int(data['failed'])==32
        print(world, data, flush=True)
        p.click('#lfCount')
        assert p.locator('#lfRows button').count()==32
        p.click('#lfRows button:last-child')
        assert p.input_value('#lfPick')=='31'
        p.click('#lfBack')
    rows=p.evaluate("""LoomJobs.state.designs.map(item=>{
      const r=item.runs[0],{earth,sun}=item.results;
      if(!earth.valid || !sun.valid)throw Error('invalid simulation');
      return [item.id,item.original.name,...item.original.angles,r.seed,r.trials,r.holdout,
              r.before.passed,r.after.passed,...r.design.angles,+earth.passed,+sun.passed];
    })""")
    assert len(rows)==32
    p.reload()
    assert p.evaluate('LoomJobs.state.designs.every(i=>i.results.sun&&i.results.earth&&i.version===1)&&LoomJobs.state.designs.length===32')
    p.click('#loomStart')
    p.click('#lmTrials')
    p.click('#ltNone')
    p.click('#ltBack')
    for sample in ('Tether-Cube-Start.json','Tether-Cube-Earth.json','Tether-Triangle-Sun.json'):
        p.click('#lmFile')
        p.set_input_files('#lmInput', APP.with_name(sample))
        p.wait_for_selector('#lmLibrary',state='hidden')
        p.click('#lmQueueAdd')
    p.click('#lmTrials')
    assert p.locator('#ltCards article').count()==35
    p.click('#ltEarth')
    p.wait_for_selector('#lfOrbit')
    assert p.locator('#lfPick option').count()==3
    outcomes=p.evaluate('LoomJobs.state.designs.slice(-3).map(i=>i.results.earth.passed)')
    assert outcomes[:2]==[False,True],outcomes
    p.click('#lfBack')
    p.click('#ltSun')
    p.wait_for_selector('#lfOrbit')
    assert p.evaluate('LoomJobs.state.designs.at(-1).results.sun.passed')
    return rows


def main():
    errors=[]
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=str(CHROME) if CHROME.is_file() else None,
                             args=['--enable-unsafe-swiftshader'])
        try:
            p=b.new_page(viewport={'width':1280,'height':850},offline=True)
            p.on('pageerror',lambda e:errors.append(str(e)))
            p.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
            rows=exercise(p)
            assert not errors,errors
        finally:
            b.close()
    buf=io.StringIO()
    writer=csv.writer(buf,lineterminator='\n')
    writer.writerow('id,shape,X,minusY,Z,seed,trials,holdout,basic_before,basic_after,final_X,final_minusY,final_Z,earth_pass,sun_pass'.split(','))
    writer.writerows(rows)
    file=Path(__file__).with_name('fleet32.csv')
    if '--write' in sys.argv:
        file.write_bytes(buf.getvalue().encode())
    else:
        assert file.read_text(encoding='utf8')==buf.getvalue()
    print('PASS 32 designs, independent deployments, replay and persistence')


if __name__=='__main__':
    main()
