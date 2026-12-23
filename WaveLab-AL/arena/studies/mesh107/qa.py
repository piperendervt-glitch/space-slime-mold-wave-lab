"""Offline smoke and regression checks for LUNA60-Mesh107.html."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
root=Path(__file__).resolve().parent
out=root.parents[3]/'verify-sun097'/'mesh107-qa'
out.mkdir(exist_ok=True,parents=True)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROME_BIN','C:/Program Files/Google/Chrome/Application/chrome.exe'),headless=True)
    try:
        for w,h in [(1440,984),(390,844),(320,680),(768,950),(1024,768)]:
            page=browser.new_page(viewport={'width':w,'height':h},offline=True)
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.set_default_timeout(6000)
            page.goto((root/'LUNA60-Mesh107.html').as_uri())
            page.wait_for_timeout(140)
            if errors:raise RuntimeError(errors)
            def check():
                assert not errors,errors
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),w
                assert not page.evaluate("document.body.innerText.includes('NaN')")
            page.screenshot(path=out/f'mesh{w}.png',full_page=True)
            check()
            assert '58 / 64' in page.inner_text('#score')
            assert '+0.24' in page.inner_text('#value'),page.inner_text('#value')
            page.click('#jump')
            assert '−1.00' in page.inner_text('#light')
            assert '+0.2' in page.inner_text('#value')
            page.click('#play')
            page.wait_for_timeout(260)
            page.click('#play')
            assert '90分 00秒' != page.inner_text('#time')
            page.click('#web')
            if w in (1440,390):page.screenshot(path=out/f'web{w}.png')
            for btn in ('plus','minus','home','explode','rays','labels','micro','explode','rays','labels'):
                page.click('#'+btn)
            for m in ('delta','travel_um','power','center_mm'):page.select_option('#metric',m)
            page.select_option('#seq','shadow')
            page.click('#jump')
            assert '光圧なし' in page.inner_text('#value')
            page.select_option('#seq','hold')
            page.click('#jump')
            assert '+0.250' in page.inner_text('#value')
            page.select_option('#design','locked')
            assert '0.000' in page.inner_text('#value')
            page.select_option('#design','B')
            assert '+0.284' in page.inner_text('#value')
            page.select_option('#design','uncoupled')
            assert '+0.319' in page.inner_text('#value')
            page.select_option('#orbiter','B')
            assert '44 / 64' in page.inner_text('#score')
            page.click('#configure')
            page.fill('#i_pair','0.05')
            page.click('#params button[type=submit]')
            assert '+0.284' in page.inner_text('#value')
            page.locator('#angle').evaluate("e=>{e.value=-1;e.dispatchEvent(new Event('input'))}")
            assert '−0.284' in page.inner_text('#value')
            check()
            with page.expect_download() as got:page.click('#export')
            assert len(got.value.path().read_text().splitlines())==1082
            print('OK',w,h,flush=True)
            page.close()
    finally:browser.close()
