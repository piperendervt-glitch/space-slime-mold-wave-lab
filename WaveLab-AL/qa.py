from pathlib import Path
import os,tempfile,sys,json
from playwright.sync_api import sync_playwright
home=Path(__file__).resolve().parent
html=home/'LUNA60-WaveLab-AL.html'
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
def test(b,w,h,full):
 p,errors=load(b,w,h)
 p.click('#alPlay');p.screenshot(path=str(home.parent/f'qa{w}.png'))
 print(w,p.inner_text('#alLead'),flush=True)
 assert '0.959' in p.inner_text('#alLead')
 def check():
  assert not errors,errors
  assert p.evaluate("""()=>['al','alRead','alTime','alPicks','alStage'].every(s=>{let o=document.getElementById(s);return o.scrollWidth<=o.clientWidth+2})"""),p.inner_text('#alValues')
  assert p.locator('#alStage').bounding_box()['height']>200
 check()
 if not full:return p.close()
 p.click('#alSection');p.screenshot(path=str(home.parent/f'section{w}.png'))
 p.click('#alReset')
 p.click('#alActions [data-value="t"]');p.click('#alScrub')
 assert p.evaluate('lab.status().rows')==601
 p.click('#alActions [data-value="t"]')
 p.click('#alPicks [data-value="mirror"]');assert '-0.959' in p.inner_text('#alLead')
 p.click('#alPicks [data-value="trained"]')
 box=p.locator('#alCanvas').bounding_box()
 x=box['x']+box['width']*.5;y=box['y']+box['height']*.5
 p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+60,y+20,steps=5);p.mouse.up();p.mouse.wheel(0,-160);p.wait_for_timeout(150)
 assert p.evaluate('lab.status().zoom>1&&lab.status().az!==0.5')
 for i,keys in enumerate([['flat','ramp','trained','early','mirror'],['120','1500','600','2400','x','y','angle','sectors'],['0','1','2','3'],['instant','fixed','memory'],['off','mirror','pro','retro','fixed','thermal','optical','history','blind'],['mirror','optical','thermal','history'],['initial','champion','no_thermal','failed','no_grating','reversed'],['solo','shadow','bonded','repel','scatter','independent'],['none','plate','slots'],['Earth','Moon','Bennu'],['fixed','spot','source','blink','pair','shadow','opposed','reflected_path']]):
  for key in keys:
   p.evaluate('([n,k])=>{lab.show(n,k);lab.seek(.33,1,.42)}',[i,key])
   check()
  if i==8:
   with p.expect_download() as evt:
    p.set_input_files('#acFile',{'name':'trial.csv','mimeType':'text/csv','buffer':b'part,phase_deg,theta_deg,amplitude_V\nnone,0,0,1\nslots,0,0,0.5\n'})
   assert evt.value.suggested_filename=='40kHz-comparison.csv'
  if i==4:
   p.click('#alPicks [data-value="1000"]');p.click('#alSection');check()
  print(w,'mode',i+1,'ok',flush=True)
 p.click('#toWave');p.click('[data-tab="shape"]');p.click('[data-bs="high"]');p.click('#map')
 p.click('#toAL');p.click('#alSettings');p.click('#inspectBody')
 assert p.locator('#bodyCompare tr').count()==10 and 'NaN' not in p.inner_text('#bodyCompare')
 with p.expect_download() as evt:p.click('#inspectSave')
 assert 'shared-body' in evt.value.suggested_filename
 p.click('#alWaveFit')
 assert p.evaluate('lab.status().custom.locks.some(x=>x===1)')
 assert p.evaluate('lab.status().custom.mask.every((x,i)=>!lab.status().custom.locks[i]||x===1)')
 check()
 with tempfile.TemporaryDirectory() as td:
  p.click('#alSettings')
  for name in ['alSave','alCSV']:
   with p.expect_download() as evt:p.click('#'+name)
   evt.value.save_as(str(Path(td)/name))
  assert Path(td,'alCSV').stat().st_size>80
  p.set_input_files('#alFile',str(Path(td)/'alSave'));p.wait_for_selector('#alDlg',state='hidden')
  assert p.evaluate('lab.status().key')=='custom'
 assert not errors,errors
 print(w,'PASS rotate zoom pose release editor locks JSON CSV',flush=True);p.close()
if __name__=='__main__':
 with sync_playwright() as pw:
  b=browser(pw)
  for w,h in [(1366,768),(390,844),(375,667)]:
   test(b,w,h,'quick' not in sys.argv and w!=375)
  b.close()

