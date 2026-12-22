from pathlib import Path
from playwright.sync_api import sync_playwright
import sys
H=Path(__file__).parent.resolve()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='C:/Program Files/Google/Chrome/Application/chrome.exe',headless=True,args=['--enable-unsafe-swiftshader','--disable-background-timer-throttling'])
 pg=b.new_page(viewport=dict(width=1440,height=900),device_scale_factor=1)
 pg.on('pageerror',lambda e: print('ERROR',e,flush=True))
 pg.on('console',lambda e: print(e.type,e.text[:2000],flush=True) if e.type in ('error','warning') else None)
 pg.goto((H/'LUNA60-WaveLab.html').as_uri())
 pg.set_default_timeout(16000)
 def snap(n):
  pg.wait_for_timeout(300)
  pg.screenshot(path=str(H/(n+'.png')))
  print(n,pg.locator('#score').inner_text(),flush=True)
 snap('first')
 pg.click('#train')
 pg.wait_for_selector('#train:not(.stop)')
 snap('trained')
 pg.click('[data-tab="shape"]')
 snap('structure')
 pg.click('[data-tab="goal"]')
 pg.set_viewport_size(dict(width=390,height=844))
 snap('phone')
 pg.set_viewport_size(dict(width=1280,height=720))
 snap('small')
 pg.click('[data-mode="slice"]')
 snap('section')
 b.close()
