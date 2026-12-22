"""Exercise the dedicated wave tab through the built game on desktop and phones."""
from qa import browser, load, sync_playwright

def exercise(p,errors,w,h):
    p.set_viewport_size(dict(width=w,height=h))
    js=p.evaluate
    def click(key):
        p.locator('#'+key).click()
    def check():
        assert not errors,errors
        assert not js("""['sfTabs','sfBody','moShell','flowSplit','sfFoot'].some(k=>{
            const e=document.getElementById(k);return e.scrollWidth>e.clientWidth+1
        })""")
        assert not any(t in p.inner_text('#moShell') for t in ('NaN','Infinity','undefined'))
    def shot():
        return p.locator('#flowStage').screenshot()
    click('presetOpen')
    click('preset_after')
    assert js("document.getElementById('sfFoot').scrollWidth<=document.getElementById('sfFoot').clientWidth+1")
    click('presetWave')
    assert js("flight.status().time===586&&!flight.status().playing")
    assert '0.580 nN' in p.inner_text('#flowInsight')
    click('sfClose')
    state=js('flight.status()')
    click('flowOpen')
    assert '0.580 nN' in p.inner_text('#flowInsight')
    assert '151.2°' in p.inner_text('#flowInsight')
    check()
    js('flight.motion.phase(0)')
    a=shot()
    js('flight.motion.phase(1.5)')
    assert shot()!=a
    click('flowSpread')
    check()
    assert js('document.querySelectorAll("#flowStage canvas").length')==2
    pixels=js("""() => {
      const q=document.getElementById('flowSamples');
      return [0,232,464].map(x=>{
        const d=q.getContext('2d').getImageData(x,0,192,192).data;
        return d.some((v,i)=>i%4===0&&(v>80||d[i+2]>100))
      })
    }""")
    assert all(pixels)
    click('flow_solar')
    assert '2.365 nN' in p.inner_text('#flowInsight')
    click('flow_both')
    assert '1.856 nN' in p.inner_text('#flowInsight')
    check()
    click('flow_beam')
    click('flowPause')
    click('flowRun')
    p.wait_for_function('document.getElementById("moTime").textContent!=="586 秒"')
    p.locator('#flowStage').scroll_into_view_if_needed()
    bounds=p.locator('#flowStage').bounding_box()
    x=bounds['x']+bounds['width']/2
    y=bounds['y']+bounds['height']*.28
    p.mouse.move(x,y)
    p.mouse.down()
    p.mouse.move(x+45,y+18,steps=6)
    p.mouse.up()
    click('flowRun')
    assert p.inner_text('#flowRun')=='時刻を進める'
    click('moReset')
    assert p.inner_text('#moTime')=='586 秒'
    click('flowTest')
    assert p.get_attribute('#mo_noBeam','aria-pressed')=='true'
    click('moH450')
    click('moFar')
    assert '正解' in p.inner_text('#moCard')
    click('moPage4')
    p.locator('#moExtra summary').click()
    assert '全出射方向' in p.inner_text('#moExtra')
    check()
    p.keyboard.press('Escape')
    assert state==js('flight.status()')
    js("flight.preset('space');flight.seek(0,0)")
    click('flowOpen')
    click('flow_beam')
    assert '波が届いていません' in p.inner_text('#flowInsight')
    click('flowSpread')
    assert '人工波の入射がありません' in p.inner_text('#flowInsight')
    check()
    click('sfClose')
    print('PASS',w,h,'wave field, 3 phase maps, playback, drag, source filters, zero flux and quiz',flush=True)

if __name__=='__main__':
    with sync_playwright() as pw:
        b=browser(pw)
        try:
            p,errors=load(b,390,844)
            for size in [(390,844),(320,640),(1366,768),(740,360)]:
                exercise(p,errors,*size)
        finally:
            b.close()
