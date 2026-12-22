"""UI / physics consistency for the multi-tether lab."""
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
CHROME = Path(os.environ.get('CHROME_BIN', 'C:/Program Files/Google/Chrome/Application/chrome.exe'))


def check(p, mobile):
    def press(selector):
        target = p.locator(selector)
        target.tap() if mobile else target.click()

    def pick(field, val):
        assert p.select_option('#s'+field, str(val)) == [str(val)]

    def content(name):
        return p.locator('#str'+name).inner_text()

    def contained():
        assert p.locator('#panel').evaluate('el=>el.scrollWidth<=el.clientWidth+1')
        assert 'NaN' not in p.inner_text('#instrument')

    press('#stringsStart')
    assert '176 体' in content('N')
    assert '1.92 kg' in content('W')
    contained()
    pick('Length', 1000)
    pick('Strands', 1)
    assert p.is_disabled('#sSpacing') and p.is_disabled('#strDrift')
    assert content('Err') == '42.29 mm'
    assert '2 本以上' in content('Read')
    for n, expected in [(16, '10.58 mm'), (64, '5.303 mm')]:
        pick('Strands', n)
        assert content('Err') == expected
        assert content('Bias') == '23.07 m'
    before = [content(field) for field in ['Err', 'Bias', 'Gain']]
    pick('Phase', -100)
    assert before == [content(field) for field in ['Err', 'Bias', 'Gain']]
    assert '判別不能' in content('Read')
    pick('Count', 101)
    assert '6,464 体' in content('N')
    press('#strFit')
    assert p.get_attribute('#strFit', 'aria-pressed') == 'true'
    contained()
    if not mobile:
        canvas = p.locator('#stringField')
        image = canvas.screenshot()
        canvas.hover()
        p.mouse.down()
        p.mouse.move(616, 245, steps=3)
        p.mouse.up()
        assert image != canvas.screenshot()
        press('#strReset')
    pick('Strands', 16)
    pick('Count', 11)
    press('#strDrift')
    assert p.is_hidden('#strStatic') and p.is_visible('#strMotion')
    press('#strPlay')
    p.wait_for_function('document.querySelector("#strTime").valueAsNumber > 1')
    press('#strPlay')
    p.locator('#strTime').press('End')
    assert content('Range') == '905.8 m'
    pick('Radial', 0)
    assert content('Range') == '1,000 m' and content('Delta') == '0 m'
    pick('World', 'sun')
    pick('Length', 1000)
    pick('Spacing', 1000)
    assert content('Range') == '9,477 km'
    contained()
    press('#strDrift')
    assert '分解能不足' in content('Read')
    pick('Spacing', 1000000000)
    pick('Length', 1000000000)
    pick('Count', 101)
    pick('Strands', 64)
    pick('Line', 100)
    contained()
    press('#strDrift')
    press('#strPlay')
    press('[data-sense="frame"]')
    p.select_option('#s_count', '1')
    assert p.locator('#senseValues circle').count() == 1
    press('[data-sense="bundle"]')
    assert '176 体' in content('N')
    press('#senseBack')
    assert p.is_visible('#earthRoute')


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=str(CHROME) if CHROME.is_file() else None,
                                     args=['--enable-unsafe-swiftshader'])
        for width, height in [(1280, 850), (390, 844), (320, 640)]:
            mobile = width < 700
            p = browser.new_page(viewport={'width': width, 'height': height}, has_touch=mobile,
                                 is_mobile=mobile, offline=True, device_scale_factor=2 if mobile else 1)
            errors = []
            p.on('pageerror', lambda e: errors.append(str(e)))
            p.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
            p.set_default_timeout(7000)
            p.goto((ROOT/'LUNA60-Arena.html').as_uri())
            check(p, mobile)
            p.close()
            assert not errors, errors
            print('PASS', width, 'independent tethers, noise, differential drift, 6464 units, tab cleanup')
        browser.close()


if __name__ == '__main__':
    main()
