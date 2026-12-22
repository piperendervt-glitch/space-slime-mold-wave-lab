from pathlib import Path
import os,tempfile,sys,json
from playwright.sync_api import sync_playwright
home=Path(__file__).resolve().parent
html=home/'LUNA60-Flight.html'
chrome=Path(os.environ.get('CHROME_BIN','C:/Program Files/Google/Chrome/Application/chrome.exe'))
def browser(pw):
 return pw.chromium.launch(executable_path=str(chrome) if chrome.exists() else None,headless=True,args=['--enable-unsafe-swiftshader','--disable-background-timer-throttling'])
def load(b,w,h,scale=1):
 p=b.new_page(viewport=dict(width=w,height=h),device_scale_factor=scale,accept_downloads=True)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.on('console',lambda msg:errors.append(msg.text) if msg.type=='error' else None)
 p.set_default_timeout(8000)
 p.goto(html.as_uri());p.wait_for_timeout(250)
 if errors:print(errors,flush=True)
 assert p.evaluate('!!window.lab')
 return p,errors

def run(b,w,h,full):
 p,e=load(b,w,h)
 def capture(n):
  p.screenshot(path=str(home/f'checks/{n}{w}.jpg'),quality=94)
  if p.locator('#flightDialog').is_visible():
   print(n,p.evaluate("['sfBody','sfTabs','sfFoot'].map(k=>{let el=document.getElementById(k);return el.scrollWidth-el.clientWidth})"),flush=True)
 def click(k):p.locator('#'+k).click()
 def state():return p.evaluate('flight.status()')
 def check(t,m,s):
  p.evaluate('v=>flight.seek(...v)',[t,m]);assert p.inner_text('#sfState')==s
 assert p.evaluate('!!window.flight')
 check(100,0,'判定中');check(742,0,'離脱');check(900,0,'失敗')
 click('envOpen');capture('env');click('sTab4');capture('att')
 click('f_free');click('sTab6');p.fill('#f_tol','0');click('useEnv')
 assert p.locator('#flightDialog').is_visible()
 p.fill('#f_tol','250');click('useEnv');check(900,1,'成功')
 assert not state()['c']['free']
 click('compareOpen');capture('delta');click('case_return')
 for x,mode,st in [(221,1,'判定中'),(222,1,'離脱'),(383,2,'再進入'),(722,3,'離脱'),(900,3,'失敗')]:check(x,mode,st)
 click('mapToggle');click('sfMini');click('closeView');assert state()['mode']==2
 click('logOpen');capture('record')
 with p.expect_download() as file:click('saveExp')
 cfg=file.value.path()
 with p.expect_download() as csv:click('csvExp')
 assert len(csv.value.path().read_text().splitlines())==902
 click('jump1');assert state()['time']==383
 click('compareOpen');click('case_base');p.evaluate('flight.seek(0,0)')
 click('trainOpen');capture('train')
 if not full:
  p.fill('#f_iterations','3');p.select_option('#startShape','editor');p.click('#sfHeat',position={'x':6,'y':6})
 click('beginTraining');p.wait_for_selector('#acceptTrain',timeout=120000)
 capture('trained')
 click('acceptTrain');p.evaluate('flight.seek(900,0)')
 s=state();print('trained',s['stats']['max'],flush=True)
 if full:assert abs(s['stats']['max']-140.78927)<.01
 else:assert sum(s['locks'])>0
 click('compareOpen');capture('ab');click('selectA');assert state()['title']==('初期 2 層' if full else '波動設計取込')
 click('logOpen');p.set_input_files('#sfInput',cfg);p.wait_for_selector('#flightDialog',state='hidden')
 assert state()['time']==900 and state()['mode']==2
 click('goLab');p.wait_for_timeout(500);assert '0.959' in p.inner_text('#alLead');capture('old')
 click('toWave');p.wait_for_timeout(200);click('toAL');click('toFlight')
 click('trainOpen');click('beginTraining');click('cancelTrain');click('sfClose')
 assert p.locator('#space').is_visible() and not e,e
 print('PASS',w);p.close()
if __name__=='__main__':
 with sync_playwright() as pw:
  b=browser(pw)
  for v in [(390,844,True),(1366,768,False)]:run(b,*v)
  b.close()

