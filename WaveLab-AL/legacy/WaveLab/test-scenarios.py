from pathlib import Path
from playwright.sync_api import sync_playwright
import os, tempfile, json, struct
H=Path(__file__).resolve().parent
CHROME=Path(os.environ.get("CHROME_BIN","C:/Program Files/Google/Chrome/Application/chrome.exe"))
with sync_playwright() as p, tempfile.TemporaryDirectory() as temp:
 b=p.chromium.launch(executable_path=str(CHROME) if CHROME.exists() else None,headless=True,args=['--enable-unsafe-swiftshader','--disable-background-timer-throttling'])
 pg=b.new_page(viewport=dict(width=1366,height=768),device_scale_factor=1,accept_downloads=True)
 errors=[]
 pg.on("pageerror",lambda e:errors.append(str(e)))
 pg.on("console",lambda e:errors.append(e.text) if e.type=="error" else None)
 pg.goto((H/'LUNA60-WaveLab.html').as_uri())
 pg.set_default_timeout(30000)
 def train():
  pg.click('#train')
  pg.wait_for_selector('#compare:enabled')
  print(pg.inner_text('#missionName'),pg.inner_text('#score'),pg.inner_text('#steps'),flush=True)
 def snap(n):
  if os.environ.get('WAVE_CAPTURE')=='1':
   pg.wait_for_timeout(250)
   pg.screenshot(path=str(H/(n+'.png')))
 def save(id,ext):
  pg.click('#files')
  with pg.expect_download() as evt:pg.click('#'+id)
  f=Path(temp)/('design'+str(len(list(Path(temp).iterdir())))+'.'+ext);evt.value.save_as(f)
  return f
 pg.click('#help');pg.click('#close')
 for i in range(3):
  if i:pg.click('#pass')
  train()
  assert pg.locator('#pass').is_visible()
  if i==2:
   pg.click('[data-in="0"]');snap('route')
   pg.click('#details');snap('report');pg.click('#close')
 pg.click('#pass')
 assert pg.locator('[data-bs="release"].active').count()
 pg.click('#train')
 assert pg.locator('#compare:disabled').count()
 bounds=pg.locator('#map').bounding_box()
 pg.mouse.click(bounds['x']+bounds['width']*.20,bounds['y']+bounds['height']*.50)
 train()
 assert pg.locator('#pass').is_visible(),pg.inner_text('#objective')
 snap('test4')
 pg.click('#choose');pg.click('#ring');train();snap('ring')
 old=pg.inner_text('#score')
 data=save('jsonOut','json')
 payload=json.loads(data.read_text())
 assert payload['model']['task']=='custom' and payload['model']['match']
 assert payload['summary']['score']>.06
 assert len(save('csvOut','csv').read_text().splitlines())==12289
 buf=save('stlOut','stl').read_bytes()
 assert len(buf)==84+50*struct.unpack_from('<I',buf,80)[0]
 print('STL bytes',len(buf),flush=True)
 pg.click('#setup')
 pg.select_option('#medium','40');pg.select_option('#nl','3');pg.select_option('#vary','layers');pg.select_option('#budget','8');pg.click('#apply')
 assert 'kHz' in pg.inner_text('#modelLabel')
 pg.click('[data-tab="shape"]');pg.select_option('#plane','2');pg.click('[data-bs="high"]');pg.click('#map');snap('phase')
 train()
 assert '8' in pg.inner_text('#steps')
 js=json.loads(save('jsonOut','json').read_text())
 assert js['model']['mask']==payload['model']['mask']
 assert sum(js['model']['phaseLocks'][1])>0
 pg.click('#files');pg.set_input_files('#file',str(data));pg.wait_for_selector('#dialog',state='hidden')
 assert pg.inner_text('#score')==old
 assert 'GHz' in pg.inner_text('#modelLabel')
 assert not errors,errors
 print('PASS missions, JSON, CSV, STL, acoustic, phase lock, reload')
 b.close()
