"""Offline single-file viewer regression checks. No network, saved profile or external uploads."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
root=Path(__file__).resolve().parent
out=root.parents[3]/'verify-sun097'/'research098-qa'
out.mkdir(exist_ok=True,parents=True)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROME_BIN','C:/Program Files/Google/Chrome/Application/chrome.exe'),headless=True)
    try:
        for w,h in [(1440,960),(390,844),(320,680),(768,948)]:
            page=browser.new_page(viewport={'width':w,'height':h},offline=True)
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.set_default_timeout(4000)
            page.goto((root/'LUNA60-Research098-105.html').as_uri())
            assert not errors,errors
            assert '74.09' in page.inner_text('#comparison')
            assert page.locator('#nav button').count()==8
            if w in (1440,390):page.screenshot(path=out/f'results{w}.png',full_page=True)
            page.click('#rigid')
            assert '13 / 16' in page.inner_text('#card')
            if w==390:page.locator('#card').screenshot(path=out/'study101.png')
            for i in range(98,106):
                page.click(f'[data-phase="{i}"]')
                assert str(i) in page.inner_text('#card')
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(i,w)
            page.select_option('#side','-1')
            assert '61.17' in page.inner_text('#comparison')
            for value in ['original','replay','frozen','live']:
                page.select_option('#method',value)
                assert page.locator('tr.selected').count()==1
            page.click('#vel')
            page.click('#impact')
            assert '40.00' in page.inner_text('#lap')
            page.click('#zoom')
            assert '70.00' in page.inner_text('#lap')
            page.click('#play')
            page.wait_for_timeout(350)
            assert '70.00' not in page.inner_text('#lap')
            page.click('#play')
            for selector in ['#pathBtn','#plus','#minus','#home']:
                page.click(selector)
            with page.expect_download() as got:page.click('#export')
            assert len(got.value.path().read_text().splitlines())>3800
            assert not errors,errors
            print('Viewer OK',w,h)
            page.close()
    finally:
        browser.close()
