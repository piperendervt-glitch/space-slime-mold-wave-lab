"""Integration testing for the offline build in headless Chrome."""
from qa import *
def run_tests(b,w,h):
 p,e=load(b,w,h)
 js=p.evaluate
 def capture(key):
  p.screenshot(path=str(home/f'checks/orbit-{key}{w}.jpg'),quality=94)
  if p.locator('#flightDialog').is_visible():
   assert js("['sfBody','sfTabs','sfFoot'].every(k=>{let el=document.getElementById(k);return el.scrollWidth-el.clientWidth<2})"),key
 def click(k):p.locator('#'+k).click()
 def close():click('sfClose')
 def st():return js('flight.status()')
 def seek(t,m=0):js("v=>flight.seek(...v)",[t,m])
 js("flight.preset('base');flight.waves(1,.1);flight.seek(8,0,-.52,.42,.93)")
 capture("beam")
 assert js('document.querySelector(".sfTop").scrollWidth<=innerWidth')
 a=js("flight.flux()");assert abs(a['energy'])<1e-11 and a['impulse']<1e-10,a
 capture('flux');click('seeField');js('flight.fieldPhase(.4)');capture('ey')
 click('field_before');click('fieldDiff');click('fieldBack');click('lightMode0')
 click('presetOpen');capture('preset');click('pr_fail');click('preset_reentry');click('presetRun')
 for t,status in [(221,'判定中'),(222,'離脱'),(383,'再進入'),(722,'離脱'),(1200,'失敗')]:
  seek(t,3);assert p.inner_text('#sfState')==status
 capture('reentry')
 click('presetOpen');click('pr_pass');click('preset_after');click('presetRun')
 seek(890,3);p.select_option('#sRate','120×');click('sPlay')
 p.wait_for_function("flight.status().time>1020");assert st()['playing'];click('sPlay')
 seek(1000,3);s=st()
 assert s['stats']['ok'] and s['stats']['max']<141 and s['row']['dist']>150 and s['band'][0]>0,s['row']
 seek(1750,3);capture("post");assert st()['band'][0]>s['band'][0]
 seek(5700,2);s=st()
 print('t / max / now / events',s['time'],s['stats']['max'],s['row']['dist'],[(x[0],x[1]) for x in s['events']][:8],flush=True)
 assert s['stats']['ok'] and not s['row']['valid'] and not s['flightFault']
 click('forecastOpen');p.fill('#windowTime','5700');click('goStill');capture('long')
 click('logOpen')
 with p.expect_download() as file:click('saveExp')
 cfg=file.value.path()
 with p.expect_download() as csv:click('csvExp')
 raw=csv.value.path().read_text().splitlines()
 assert 'solar_Fx_N' in raw[0] and len(raw)>5701 and len(raw[1].split(','))==len(raw[0].split(','))
 close();js("flight.preset('base')")
 click('logOpen');p.set_input_files('#sfInput',cfg);p.wait_for_selector('#flightDialog',state='hidden')
 assert st()['time']==5700 and st()['row']['dist']==s['row']['dist']
 click('forecastOpen');click('autoTrace');click('goStill');seek(1800,3);assert st()['time']==900
 click('forecastOpen');click('autoTrace');p.fill('#windowTime','900');click('goStill')
 js("flight.preset('base');flight.seek(0,0)")
 click('worldOpen');p.wait_for_function("document.querySelector('#wu_sun').textContent.includes('失敗')");capture('worlds')
 click('wu_europa');click('wuApply');seek(1287);assert st()['row']['irradiance']>50
 seek(1288);assert st()['row']['shadowBy']=='jupiter' and st()['row']['irradiance']==0
 click('envOpen');click('sTab0');p.select_option('#f_planet','sun');click('sTab1');assert p.locator('#f_au').is_disabled()
 click('useEnv');seek(500,1);assert st()['c']['planet']=='sun' and abs(st()['row']['irradiance']-1361)<1e-6
 capture('solar')
 js("flight.preset('base');flight.seek(100,0)")
 click('envOpen');click('sTab0');p.select_option('#f_planet','jupiter');click('useEnv');seek(40,0)
 assert abs(st()['row']['irradiance']-50.277)<.01
 js("flight.waves(1,1.3)");capture('jove')
 js("flight.seek(500,1)");capture('jovemap')
 if w==390:
  js("flight.preset('trained');flight.seek(67000,3)")
  assert st()['traceStart']>0 and not st()['flightFault']
  seek(5700,0);assert abs(st()['row']['dist']-s['row']['dist'])<1e-6
  js("flight.preset('base')");click('envOpen');click('sTab0');p.fill('#f_alt','0.01');p.fill('#f_gravScale','2');click('useEnv');seek(850)
  assert st()['stats']['impact'] and st()['time']<900 and not st()['playing']
 assert not e,e
 print('ORBIT PASS',w,flush=True);p.close()
if __name__=='__main__':
 with sync_playwright() as pw:
  b=browser(pw)
  for size in [(390,844),(1366,768),(320,650)]:run_tests(b,*size)
  b.close()

