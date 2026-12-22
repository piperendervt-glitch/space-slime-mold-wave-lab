"""Exercise the offline SW37–44 viewer with Chromium via Python Playwright."""
import csv
import json
import math
import os
from pathlib import Path
import re

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
APP = ROOT/'LUNA60-Adaptive.html'
RESULTS = ROOT/'records.json'


def browser(pw):
    chrome = Path(os.environ.get('CHROME_BIN','C:/Program Files/Google/Chrome/Application/chrome.exe'))
    return pw.chromium.launch(executable_path=str(chrome) if chrome.is_file() else None,
                              headless=True, args=['--disable-background-timer-throttling'])


def watch(page):
    errors = []
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('console',lambda m: errors.append(m.text) if m.type=='error' else None)
    page.on('request',lambda r: errors.append(r.url) if r.url.startswith(('http:','https:')) else None)
    page.set_default_timeout(12000)
    return errors


def state(page):
    return page.evaluate('window.adaptive.state()')


def ready(page):
    page.wait_for_function('!!window.adaptive')
    page.evaluate('document.fonts.ready.then(()=>adaptive.play(false))')
    assert 37<=state(page)['stage']<=44


def clean(page,errors):
    assert not errors,errors
    assert not re.search(r'NaN|undefined|Infinity',page.inner_text('body'))
    overshoot=page.evaluate('document.documentElement.scrollWidth-innerWidth')
    assert overshoot<=2,(page.viewport_size,overshoot)
    for selector in ('#sky','#graph'):
        assert page.locator(selector).is_visible(),selector
        assert page.locator(selector).evaluate('el=>el.width>0&&el.height>0')


def links(case,frame):
    """Cross-check the spatial hash independently using an all-pairs pass."""
    if 'links' in frame:
        return frame['links']
    d=frame.get('range_m',case.get('range_m',0))
    if not d:
        return []
    points=frame['p']
    active=frame.get('alive',[True]*len(points))
    return [(j,i) for i,p in enumerate(points) if active[i]
            for j in range(i) if active[j] and math.dist(p,points[j])<=d]


def replay(page,stages,errors):
    """Check time lookup against recorded samples, including nonuniform fault timestamps."""
    count=0
    for stage in stages:
        n=stage['id']
        for k,c in enumerate(stage['cases']):
            frames=c['frames']
            chosen=[frames[0],frames[len(frames)//2],frames[-1]]
            fractions=[f['t']/frames[-1]['t'] for f in chosen]
            states=page.evaluate("""([n,k,fractions])=>{
                adaptive.select(n,k);adaptive.play(false)
                return fractions.map(t=>{adaptive.seek(t);return adaptive.state()})
            }""",[n,k,fractions])
            for snapshot,f,t in zip(states,chosen,fractions):
                assert (snapshot['stage'],snapshot['caseIndex'])==(n,k)
                assert not snapshot['playing'] and snapshot['fraction']==t
                assert math.isclose(snapshot['value'],f['value'],abs_tol=1.e-7),(n,k,t,snapshot,f['value'])
            end=states[-1]
            frame=frames[-1]
            assert end['count']==sum(frame.get('alive',[True]*len(frame['p'])))
            assert end['links']==len(links(c,frame))
            assert end['obstacles']==len(frame.get('obstacles',c.get('obstacles',[])))
            if 'roles' in frame:
                assert end['role']==frame['roles'][0]
                if frame.get('alive',[True])[0]:
                    assert end['role'] in page.text_content('#roles') or end['mode']
                else:
                    assert '通信停止' in page.text_content('#roles')
            if frame.get('component') is not None:
                assert page.text_content('#edges')==str(frame['component'])+' 体'
            assert page.text_content('#title')==stage['name']
            assert page.text_content('#metric')==c.get('metric',stage['metric'])
            assert page.text_content('#unit')==c.get('unit',stage.get('unit',''))
            assert page.text_content('#reason')==c['reason']
            assert page.text_content('#verdict')==c.get('verdict','最終 成功' if c['passed'] else '最終 失敗')
            assert page.locator('#member option').count()==len(frames[-1]['p'])
            assert page.locator('#case').input_value()==str(k)
            assert page.locator('#case option').count()==len(stage['cases'])
            assert end['shape']==c['shape']
            if n==41:
                change=next(((a,b) for a,b in zip(frames,frames[1:]) if a['value']!=b['value']),None)
                if change:
                    a,b=change
                    page.evaluate('t=>adaptive.seek(t)',(a['t']+b['t'])/(2*frame['t']))
                    assert state(page)['value']==a['value']
                    page.evaluate('adaptive.seek(1)')
            if 'q' in frame:
                for snapshot,f in zip(states,chosen):
                    a,b=snapshot['q'],f['q'][0]
                    assert math.isclose(abs(sum(x*y for x,y in zip(a,b))),1.,abs_tol=2.e-6)
                if 'n' in frame:
                    axis=page.evaluate('q=>basis(q)[2]',frame['q'][0])
                    assert math.dist(axis,frame['n'][0])<2.e-5,(axis,frame['n'][0])
            if len(frame['p'])==1:
                assert page.is_hidden('#member')
                assert page.is_visible('#glass')
            if frame.get('orb') and frame.get('stars'):
                assert state(page)['mode'] and page.is_hidden('#member')
                assert page.inner_text('#live') in ('圏内','離脱中','再進入')
                assert (page.inner_text('#live')=='離脱中')==(frame['value']>c['threshold'])
                # Mid-arc radius stays close to the recorded orbit, with no chord dip.
                a,b=frames[-2:]
                radius=page.evaluate('t=>{adaptive.seek(t);return Math.hypot(...now.orb.slice(0,2))}',
                                     (a['t']+b['t'])/(2*frame['t']))
                assert math.isclose(radius,(math.hypot(*a['orb'][:2])+math.hypot(*b['orb'][:2]))/2,abs_tol=1e-11)
                page.evaluate('adaptive.seek(1)')
                page.click('#mode')
                assert not state(page)['mode']
            clean(page,errors)
            count+=1
    return count


def crosscheck_csv(page,case,errors):
    page.click('#info')
    page.locator('#details').wait_for(state='visible')
    clean(page,errors)
    assert page.text_content('#description')==case['description']
    assert page.text_content('#criterion')==case['criterion']
    assert page.locator('#stats div').count()==len(case.get('stats',{}))
    with page.expect_download() as export:
        page.click('#save')
    with export.value.path().open(encoding='utf-8-sig',newline='') as f:
        rows=csv.DictReader(f)
        for frame in case['frames']:
            adjacency=[[] for _ in frame['p']]
            for a,b in links(case,frame):
                adjacency[a].append(b+1)
                adjacency[b].append(a+1)
            for i,xyz in enumerate(frame['p']):
                row=next(rows)
                assert float(row['seconds'])==frame['t'] and int(row['node'])==i+1
                assert [float(row[k]) for k in ('x_m','y_m','z_m')]==xyz
                assert int(row['alive'])==int(frame['alive'][i] if 'alive' in frame else 1)
                assert float(row['value'])==frame['value']
                assert float(row['side_mm'])==case['side'] and float(row['mass_g'])==case['grams']
                for key,headers in [('v',('vx_m_s','vy_m_s','vz_m_s')),('ref',('ref_x_m','ref_y_m','ref_z_m')),('f',('fx_nN','fy_nN','fz_nN')),('n',('nx','ny','nz')),
                                    ('q',('qx','qy','qz','qw')),
                                    ('tau',('tau_x_nN_mm','tau_y_nN_mm','tau_z_nN_mm')),
                                    ('orb',('orbit_x_au','orbit_y_au','orbit_z_au'))]:
                    cells=[row[a] for a in headers]
                    if key in frame:
                        expected=frame[key] if key in ('orb','ref') else frame[key][i]
                        assert list(map(float,cells))==expected
                    else:
                        assert cells==['']*len(headers)
                adjacent=sorted(adjacency[i])
                assert row['role']==frame.get('roles',case.get('roles',['']*len(frame['p'])))[i]
                assert int(row['passed'])==int(case['passed'])
                objects=row['obstacles_xyzr_m']
                actual=[list(map(float,group.split())) for group in objects.split(' | ')] if objects else []
                assert actual==[[*o['p'],o['r']] for o in frame.get('obstacles',case.get('obstacles',[]))]
                assert list(map(int,row['neighbors'].split()))==adjacent
                if 'range_m' in frame:
                    assert math.isclose(float(row['range_m']),frame['range_m'])
                    assert bool(int(row['approx_links']))==('links' not in frame)
                if 'tx_mW' in frame and 'levels' in frame:
                    assert float(row['tx_mW'])==frame['tx_mW'][i]
                    received={1+(b if i==a else a):power for (a,b),power in
                              zip(frame['links'],frame['levels']) if i in (a,b)}
                    assert list(map(float,row['rx_dBm_by_neighbor'].split()))==[received[j] for j in adjacent]
        assert next(rows,None) is None
    page.click('#close')
    page.locator('#details').wait_for(state='hidden')


def controls(page,stages,touch,errors):
    def press(selector):
        loc=page.locator(selector)
        if touch:
            loc.tap()
        else:
            loc.click()

    for stage in stages:
        n=stage['id']
        press(f'#stage [data-id="{n}"]')
        assert state(page)['stage']==n
        page.evaluate('adaptive.play(false)')
        k=min(1,len(stage['cases'])-1)
        page.locator('#case').select_option(str(k))
        assert state(page)['caseIndex']==k
        clean(page,errors)
        press('#compare')
        assert page.locator('#comparison').is_visible()
        assert page.locator('#compareList button').count()==len(stage['cases'])
        press('#compareList button:first-child')
        assert state(page)['caseIndex']==0
        page.evaluate('adaptive.seek(.5)')
        if state(page)['mode']:press('#mode')
        if page.is_visible('#member'):
            page.select_option('#member','1')
            assert state(page)['member']==1
            if page.is_visible('#focus'):
                press('#focus')
                assert state(page)['flags']['focus'] and page.is_visible('#glass')
                assert page.is_hidden('#link') and page.is_hidden('#mode')
                assert '2 号' in page.text_content('#note')
                press('#focus')
    for n in {stages[0]['id'],stages[-1]['id']}:
        page.evaluate('n=>{adaptive.select(n,0);adaptive.seek(.5)}',n)
        for key in ('#map','#velocity','#follow','#link','#depth','#arrow','#path','#beam','#torque','#glass','#mode'):
            if not page.is_visible(key):continue
            previous=page.get_attribute(key,'aria-pressed')
            press(key)
            assert page.get_attribute(key,'aria-pressed')!=previous
            press(key)
    page.evaluate('adaptive.seek(.5)')
    press('#side')
    assert state(page)['tilt']==0
    side=page.locator('#sky').screenshot()
    press('#top')
    assert state(page)['tilt']==90
    assert page.locator('#sky').screenshot()!=side
    press('#home')
    page.evaluate('adaptive.camera(-37,28,1.05)')
    if not touch:
        sky=page.locator('#sky')
        sky.scroll_into_view_if_needed()
        box=sky.bounding_box()
        assert box['width']>200 and box['height']>100,box
        x,y=box['x']+.45*box['width'],box['y']+.45*box['height']
        previous=state(page)
        page.mouse.move(x,y)
        page.mouse.down()
        page.mouse.move(x+48,y+17,steps=4)
        page.mouse.up()
        assert state(page)['yaw']!=previous['yaw']
        page.mouse.wheel(0,-140)
        page.wait_for_function('z=>adaptive.state().zoom>z',arg=previous['zoom'])
    page.locator('#seek').press('End')
    assert state(page)['fraction']==1
    page.locator('#seek').press('Home')
    assert state(page)['fraction']==0
    press('#play')
    page.wait_for_function('adaptive.state().playing&&adaptive.state().fraction>0')
    press('#play')
    assert not state(page)['playing']
    press('#graph')
    assert .2<state(page)['fraction']<.8,state(page)
    press('#reset')
    page.evaluate('adaptive.play(false)')
    assert state(page)['fraction']<.05
    clean(page,errors)
    for s in stages:
        k=max(range(len(s['cases'])),key=lambda j:len(s['cases'][j]['frames'][0]['p'])) if s['id']==40 and not touch else next((i for i,c in enumerate(s['cases']) if c['frames'][0].get('levels')),0)
        page.evaluate('([id,k])=>adaptive.select(id,k)',[s['id'],k])
        case=s['cases'][k]
        first=case['frames'][0]
        if first.get('levels') and 'tx_mW' in first:
            if state(page)['mode']:
                assert page.is_hidden('#radio')
                press('#mode')
            press('#radio')
            assert page.is_visible('#signal')
            levels=sorted([db for pair,db in zip(first['links'],first['levels']) if 0 in pair],reverse=True)
            assert len(levels)==page.locator('#rx tbody tr').count()
            if levels:
                assert abs(float(page.text_content('#span').split()[0])-levels[0])<.0051
                db=page.locator('#rx tbody tr:first-child td:nth-child(3)').text_content()
                assert math.isclose(float(db),levels[0],abs_tol=.000501)
            press('#close')
        crosscheck_csv(page,case,errors)
    clean(page,errors)


def main():
    stages=json.loads(RESULTS.read_text(encoding='utf8'))['stages']
    assert stages and all(37<=s['id']<=44 for s in stages)
    assert len({s['id'] for s in stages})==len(stages)
    with sync_playwright() as pw:
        b=browser(pw)
        try:
            for w,h,touch in [(1280,800,False),(390,844,True),(320,640,True),(844,390,True)]:
                page=b.new_page(viewport={'width':w,'height':h},has_touch=touch,is_mobile=touch)
                errors=watch(page)
                page.goto(APP.as_uri())
                ready(page)
                count=replay(page,stages,errors)
                assert count==sum(len(s["cases"]) for s in stages)
                controls(page,stages,touch,errors)
                page.close()
                print(f'PASS {w}x{h}: {count} adaptive cases, camera, timeline, radio, positions, velocities and roles CSV',flush=True)
        finally:
            b.close()


if __name__=='__main__':
    main()
