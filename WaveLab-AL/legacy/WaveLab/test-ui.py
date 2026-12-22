"""Offline UI smoke test. Requires Python, playwright and Chrome (or its Chromium)."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright


HTML = Path(__file__).resolve().with_name("LUNA60-WaveLab.html")
CHROME = Path(os.environ.get("CHROME_BIN", "C:/Program Files/Google/Chrome/Application/chrome.exe"))


def check(page, width, height):
    click, find = page.click, page.locator
    page.set_default_timeout(30000)
    page.goto(HTML.as_uri())
    page.wait_for_selector("#viewer canvas")
    assert not find("#fail").is_visible()
    click("#play")  # Pause phase animation so camera checks are repeatable.

    def footprint():
        overflow = page.evaluate("""() => [...document.querySelectorAll(
          'html, body, header, main, #panel, .edit, .stats, #stage'
        )].filter(x=>x.scrollWidth>x.clientWidth+1).map(x=>[x.id||x.className||x.tagName,x.scrollWidth,x.clientWidth])""")
        assert not overflow, overflow
        for name in ["#train", "#map", "#viewer", "#compare"]:
            box = find(name).bounding_box()
            assert box and box["x"] >= -1 and box["x"] + box["width"] <= width+1, (name, box)

    def score():
        return float(find("#score").inner_text().rstrip("%"))

    def pixel():
        # Unobstructed sample inside the brush stroke but away from the grid.
        return find("#map").evaluate("c=>[...c.getContext('2d').getImageData(180,215,1,1).data]")

    def stroke():
        pad = find("#map")
        pad.scroll_into_view_if_needed()
        b = pad.bounding_box()
        x, y = b["x"] + b["width"]*.28, b["y"] + b["height"]*.335
        page.mouse.move(x-6, y)
        page.mouse.down()
        page.mouse.move(x+6, y, steps=3)
        page.mouse.up()

    footprint()
    click("#clear")
    blank = pixel()
    click('[data-br="add"]')
    stroke()
    green = pixel()
    assert green != blank and score() > 0
    click('[data-br="minus"]')
    stroke()
    assert pixel() not in (blank, green) and score() < 0
    click('[data-br="erase"]')
    stroke()
    assert pixel() == blank and score() == 0
    click('[data-br="add"]')
    stroke()
    for i in (0, 2, 1):
        click(f'[data-in="{i}"]')
        assert find(f'[data-in="{i}"].active').count() == 1
        assert (pixel() == green) == (i == 1)

    click('[data-tab="shape"]')
    footprint()
    assert find('[data-mode="solid"].active').count()
    click('[data-bs="pin"]')
    unpinned = pixel()
    stroke()
    pinned = pixel()
    assert pinned != unpinned
    click("#undo")
    assert pixel() == unpinned
    # Small screens hide the redo button. Use the equivalent keyboard shortcut.
    if find("#redo").is_visible():
        click("#redo")
    else:
        page.keyboard.press("Control+y")
    assert pixel() == pinned
    old = score()
    click("#train")
    page.wait_for_selector("#compare:enabled")
    new = score()
    assert new > old and pixel() == pinned, (old, new)
    click("#compare")
    assert score() == old and find("#train").is_disabled()
    click("#compare")
    assert score() == new and find("#train").is_enabled()
    click('[data-tab="goal"]')
    click('[data-mode="solid"]')
    click('[data-view="top"]')
    viewer = find("#viewer canvas")
    top = viewer.screenshot()
    click("#orbit")
    assert find("#orbit.active").count()
    b = viewer.bounding_box()
    x, y = b["x"] + .5*b["width"], b["y"] + .5*b["height"]
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x+45, y-38, steps=3)
    page.mouse.up()
    assert not find("#orbit.active").count()
    assert viewer.screenshot() != top
    click('[data-mode="slice"]')
    assert find("#sliceBar").is_visible() and find('[data-view="side"].active').count()
    previous = find("#sy").inner_text()
    find("#slice").press("ArrowRight")
    assert previous != find("#sy").inner_text()
    click('[data-mode="field"]')
    assert find("#sliceBar").is_hidden()
    footprint()
    print(f"PASS {width}x{height} | score {old:.2f}% -> {new:.2f}%", flush=True)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=str(CHROME) if CHROME.is_file() else None,
            headless=True, args=["--enable-unsafe-swiftshader", "--disable-background-timer-throttling"])
        for w, h in [(1366, 768), (390, 844)]:
            page = browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text) if m.type=="error" else None)
            check(page, w, h)
            assert not errors, errors
            page.close()
        browser.close()
