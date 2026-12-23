"""Regression check for the local, self-contained LUNA60 body viewer."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
folder=Path(__file__).resolve().parent
out=folder.parents[3]/'verify-sun097'/'body106-qa'
out.mkdir(exist_ok=True,parents=True)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROME_BIN','C:/Program Files/Google/Chrome/Application/chrome.exe'),headless=True)
    try:
        for w,h in [(1440,995),(390,844),(320,680),(768,950),(1024,768)]:
            page=browser.new_page(viewport={'width':w,'height':h},offline=True)
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.set_default_timeout(5000)
            page.goto((folder/'LUNA60-Body106.html').as_uri())
            page.wait_for_timeout(120)
            assert not errors,errors
            assert '40.23' in page.inner_text('#values')
            assert '30 / 32' in page.inner_text('#stress')
            if w in (1440,390,320):page.screenshot(path=out/f'body{w}.png',full_page=True)
            page.click('#kick')
            assert '40.00' in page.inner_text('#now')
            page.click('#play')
            page.wait_for_timeout(350)
            assert '40.00' not in page.inner_text('#now')
            page.click('#play')
            page.select_option('#comparison','replay')
            for m in (1,2,4,5,3):
                page.click(f'[data-m="{m}"]')
            page.select_option('#side','-2000')
            for b in ('explode','labels','rays','plus','minus','home'):
                page.click('#'+b)
            page.select_option('#length','4')
            assert '28 / 32' in page.inner_text('#stress')
            for scene in ['design','lateKick','long','roll','spinKick']:
                page.select_option('#scene',scene)
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(scene,w)
                if scene=='roll':assert '1.0°' in page.inner_text('#why')
            page.select_option('#comparison','silent')
            with page.expect_download() as got:page.click('#export')
            assert len(got.value.path().read_text().splitlines())>3800
            assert not errors,errors
            print('Viewer OK',w,h)
            page.close()
    finally:
        browser.close()
