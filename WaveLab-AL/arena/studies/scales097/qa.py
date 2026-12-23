"""Run with python qa.py after node build.cjs. Requires Playwright and Chrome.
Screenshots are optional (pass --screens directory) and never sent anywhere.
"""
import csv
from pathlib import Path
from tempfile import TemporaryDirectory
import os, argparse
from playwright.sync_api import sync_playwright, expect

APP = Path(__file__).with_name('LUNA60-Scales097.html').resolve()
CHROME = os.environ.get('CHROME_BIN', 'C:/Program Files/Google/Chrome/Application/chrome.exe')


def test(page, width, height, out):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_viewport_size({'width': width,'height':height})
    page.goto(APP.as_uri())
    expect(page.locator("#aAng")).not_to_be_empty()
    page.set_default_timeout(4000)
    def screen(tag):
        if out:
            page.screenshot(path=out/f'{tag}-{width}.png',full_page=True)
        assert not errors, errors
        assert page.evaluate('document.body.scrollWidth <= innerWidth'),width
    click=page.click
    read=page.inner_text
    screen('body')
    click('[data-view="section"]')
    screen('section')
    click('[data-view="body"]')
    assert read('#aAng')=='51.5°' and read('#bAng')=='28.0°'
    assert '7.94 m' in read('#both')
    click('#finish')
    assert read('#moving')=='7.94 m'
    assert read('#locked')=='10.96 m'
    page.select_option('#fixed','0')
    assert read('#locked')=='0.43 m'
    click('[data-view="moon"]')
    click('[data-key="error"]')
    screen('orbit')
    click('#entry')
    assert '影' in read('#sunState')
    assert read('#forceX')=='0.000 nN'
    click('#exit')
    assert '日照' in read('#sunState')
    click('[data-view="body"]')
    click('[data-key="temp"]')
    click('#options')
    screen('params')
    click('[data-set="thin"]')
    click('#params button[type=submit]')
    assert read('#aAng') == '0.0°'
    click('#options')
    click('[data-set="insulated"]')
    click('#params button[type=submit]')
    click('#finish')
    assert float(read('#aAng')[:-1]) > 0
    click('#options')
    click('[data-set="base"]')
    click('[data-set="flip"]')
    click('#params button[type=submit]')
    click('#finish')
    assert read('#aRatio') == '32%' and read('#forceY').startswith('-')
    click('#balance')
    assert read('#aAng')==read('#bAng')
    click('#back')
    assert read('#moving')=='0 m'
    click('#play')
    expect(page.locator('#seek')).not_to_have_value('0')
    click('#play')
    for el in ('#rays','#plus','#minus','#home','[data-key="force"]','#notes','#info [data-close]'):
        click(el)
    with TemporaryDirectory() as td:
        with page.expect_download() as dl:
            click('#csv')
        file=Path(td)/'trace.csv'
        dl.value.save_as(file)
        with file.open(encoding='utf-8-sig',newline='') as f:
            rows=list(csv.DictReader(f))
        assert len(rows)>3500 and rows[0]['time_s']=='0'
        assert abs(float(rows[-1]['error_m'])-9.586176)<1e-4
        assert rows[-1]['routeA_pct']=='50' and rows[1]['fixed_deg']=='45'
    page.select_option('#laps','30')
    click('#finish')
    assert read('#clock')=='58:53:44',read('#clock')
    assert not errors,errors
    print(width,'OK')


if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--screens',type=Path)
    args=parser.parse_args()
    if args.screens:
        args.screens.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=CHROME, headless=True, args=['--disable-background-networking'])
        try:
            for w,h in ((1440,900),(390,844),(768,1024),(320,640)):
                page=browser.new_page(offline=True)
                try:
                    test(page,w,h,args.screens)
                finally:
                    page.close()
        finally:
            browser.close()
