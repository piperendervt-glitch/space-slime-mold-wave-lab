from qa import *
def check(b,w,h,full=False):
 p,e=load(b,w,h);js=p.evaluate
 def snap(key):
  p.screenshot(path=str(home/f'checks/s-{key}{w}.jpg'),quality=93)
  print(key,js("""[...document.querySelectorAll('#studio,#sdPanel,.sdNav,.sfTop,.sdHeader,#sdMeters,.sdFooter')].map(x=>[x.className||x.id,x.scrollWidth-x.clientWidth]).filter(t=>t[1]>1)"""),str(e)[:300],flush=True)
 def click(k):p.click('#'+k)
 def st():return js('flight.studio.status()')
 def seek(t,m=0):js('v=>flight.seek(...v)',[t,m])
 def waitTraining():p.wait_for_function('!flight.studio.status().running',timeout=120000)
 js("flight.preset('base');flight.seek(388,0)");snap('flight')
 assert not e,e
 click('vectorOpen');snap('vector');click('vectorApply')
 click('studioOpen');p.wait_for_timeout(330);snap('design')
 assert st()['project']['id']=='recover'
 click('sdPair');initial=st()['project'];assert sum(initial['locks'])==256
 snap('pair')
 click('sdTooloutput');click('sdPlace');assert sum(st()['project']['locks'])==272
 click('sdUndo');assert st()['project']['h']==initial['h']
 click('sdCell3');click('sdCellLock')
 click('sdTab1');snap('bench');a=st()['row']['Fbeam']
 p.locator('#sdSpot').click(position={'x':76,'y':55})
 click('sdBeam');assert st()['row']['beam']==0
 click('sdBeam');assert st()['row']['beam']>0 and st()['row']['Fbeam']!=a
 click('sdSync');click('sdTab2');snap('learn')
 p.fill('#sdOpt_iterations','3');p.locator('#sdOpt_iterations').press('Tab')
 click('sdTrain');waitTraining();state=st();assert state['trial']['after']
 click('sdAccept');after=st()['project']
 assert all(x==after['h'][i] for i,x in enumerate(initial['h']) if initial['locks'][i]);snap('launch')
 click('sdNext');seek(601);snap('result');assert st()['book'][0]['judgment']['ok']==js('flight.status().stats.ok')
 click('studioReturn');snap('log')
 click('sdRev0');assert st()['project']['h']==after['h']
 with p.expect_download() as f:click('sdSave')
 file=f.value.path();click('sdFlat');assert sum(st()['project']['h'])==0
 p.set_input_files('#sdFile',file)
 p.wait_for_function("document.querySelector('#sdMsg').textContent.includes('復元')")
 assert st()['project']['h']==after['h']
 if full:
  click('sdBasic');click('sdTab2');p.select_option('#sdMission','hold');p.select_option('#sdMission','recover')
  click('sdTrain');waitTraining();trial=st()['trial'];snap('learned')
  assert not trial['before']['ok'] and trial['after']['ok'],trial['after']
  print('trained',trial['after'],flush=True)
  click('sdAccept');click('sdNext');seek(600,3)
  assert js("flight.status().stats.ok") and p.inner_text('#sfState')=='成功'
  snap('passed');click('studioReturn');click('sdFit0')
  assert st()['project']['h']==trial['best']
  click('sdClose');click('logOpen')
  with p.expect_download() as f:click('saveExp')
  file=f.value.path();click('sfClose')
  js("flight.preset('base')");click('logOpen');p.set_input_files('#sfInput',file)
  p.wait_for_selector('#flightDialog',state='hidden')
  assert js("flight.status().c.goal==='recover'&&flight.status().stats.ok")
  click('studioOpen');assert len(st()['book'])==2
 click('sdClose');assert not e,e
 print('PASS studio',w,flush=True);p.close()
if __name__=='__main__':
 with sync_playwright() as pw:
  b=browser(pw)
  for w,h,full in [(390,844,True),(1366,768,False),(320,640,False)]:check(b,w,h,full)
  b.close()
