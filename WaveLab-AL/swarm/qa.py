"""Offline playback, controls, CSV and dropout checks. Requires Python Playwright + Chromium."""
import csv
import json
import os
from pathlib import Path
import re

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
APP = ROOT / "LUNA60-Swarm.html"
RESULTS = ROOT / "results.json"


def browser(pw):
    chrome = Path(os.environ.get("CHROME_BIN", "C:/Program Files/Google/Chrome/Application/chrome.exe"))
    return pw.chromium.launch(executable_path=str(chrome) if chrome.is_file() else None,
                              headless=True, args=["--disable-background-timer-throttling"])


def watch(page):
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("request", lambda r: errors.append(r.url) if r.url.startswith(("http:", "https:")) else None)
    page.set_default_timeout(10000)
    return errors


def state(frame):
    return frame.evaluate("window.swarm.state()")


def ready(frame):
    frame.wait_for_function("!!window.swarm")
    frame.evaluate("document.fonts.ready.then(()=>window.swarm.play(false))")


def clean(page, errors):
    assert not errors, errors
    assert not re.search(r"NaN|undefined|Infinity", page.inner_text("body"))
    diff = page.evaluate("document.documentElement.scrollWidth - innerWidth")
    assert diff <= 2, (page.viewport_size, diff)


def verify_end(frame, case):
    end = case["frames"][-1]
    current = state(frame)
    assert current["fraction"] == 1 and not current["playing"], current
    assert current["count"] == sum(end["alive"]) and current["links"] == len(end["links"]), current
    assert current["value"] == float(frame.get_attribute("#value", "data-raw")) == end["value"]
    assert frame.text_content("#result") == ("最終 成功" if case["passed"] else "最終 失敗")
    assert frame.text_content("#reason") == case["reason"]


def playback(page, stages, errors):
    for stage in stages:
        for k, case in enumerate(stage["cases"]):
            page.evaluate("""([id,k])=>{
                swarm.select(id,k);
                swarm.seek(.5);
                swarm.seek(1)
            }""", [stage["id"], k])
            verify_end(page, case)
            clean(page, errors)
    page.click("#global")
    assert state(page)["global"]
    page.click("#up")
    assert state(page)["tilt"] == 90
    page.click("#global")
    page.click("#focus")
    assert not state(page)["global"]
    page.click("#home")
    before = state(page)
    box = page.locator("#sky").bounding_box()
    assert box["height"] > 140 and box["width"] >= 240, box
    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + 47, y + 11, steps=4)
    page.mouse.up()
    assert state(page)["yaw"] != before["yaw"]
    page.mouse.wheel(0, -140)
    page.wait_for_function("swarm.state().zoom>1")
    page.locator("#scrub").press("Home")
    assert state(page)["fraction"] == 0
    page.click("#play")
    page.wait_for_function("swarm.state().playing && swarm.state().fraction>0")
    page.click("#play")
    assert not state(page)["playing"]
    page.click("#chart")
    assert .2 < state(page)["fraction"] < .7
    clean(page, errors)


def sandbox(page, touch):
    def press(selector):
        button = page.locator(selector)
        button.tap() if touch else button.click()

    def expect(n, largest, links):
        s = state(page)
        assert s["sandbox"] and not s["playing"]
        assert (s["count"], s["largest"], s["links"]) == (n, largest, links), s

    press('#stage [data-id="5"]')
    press('#modes [data-mode="2"]')
    page.evaluate("swarm.seek(.74)")
    press("#interact")
    expect(12, 12, 24)
    for i in [2, 6, 10]:
        press(f'#nodes [data-node="{i}"]')
    expect(9, 9, 12)
    press('#modes [data-mode="1"]')
    expect(9, 3, 6)
    press('#nodes [data-node="2"]')
    expect(10, 7, 8)
    press("#restore")
    expect(12, 12, 12)
    page.locator("#spacing").press("End")
    expect(12, 1, 0)
    press("#restore")
    page.evaluate("()=>{for(let i=0;i<12;i++)swarm.toggle(i)}")
    expect(0, 0, 0)
    press("#leave")
    s = state(page)
    assert not s["sandbox"] and s["caseIndex"] == 2 and s["fraction"] == .74, s


def dialogs(page, data, errors):
    page.click("#details")
    assert page.text_content("#rules") == data["stages"][4]["criterion"]
    rows = page.locator("#scales tr").all_text_contents()
    assert len(rows) == len(data["scale"]) == len(data["grid"])
    for text, ring in zip(rows, data["scale"]):
        grid = next(r for r in data["grid"] if r["mode"] == ring["mode"] and r["n"] == ring["n"])
        for item in [ring, grid]:
            assert f"{item['connected']}/{item['samples']}　{item['median']:g}体" in text
    clean(page, errors)
    with page.expect_download() as export:
        page.click("#save")
    with export.value.path().open(encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        for frame in data["stages"][4]["cases"][2]["frames"]:
            for i, pos in enumerate(frame["p"]):
                row = next(reader)
                assert int(row["node"]) == i + 1 and bool(int(row["alive"])) == frame["alive"][i]
                assert [float(row[axis]) for axis in ("x_m", "y_m", "z_m")] == pos
                assert float(row["seconds"]) == frame["t"] and float(row["value"]) == frame["value"]
                neighbors = sorted(b if a == i else a for a, b in frame["links"] if i in (a, b))
                assert sorted(int(n) - 1 for n in row["neighbors"].split()) == neighbors
        assert next(reader, None) is None
    page.click("#close")
    page.click("#compare")
    results = page.locator("#scores [data-pass]").evaluate_all("bs=>bs.map(b=>b.dataset.pass==='true')")
    assert results == [c["passed"] for s in data["stages"] for c in s["cases"]]
    page.locator("#scores button").nth(7).click()
    assert state(page)["stage"] == 3 and state(page)["caseIndex"] == 1
    clean(page, errors)


def main():
    data = json.loads(RESULTS.read_text(encoding="utf-8"))
    with sync_playwright() as pw:
        b = browser(pw)
        for w, h, touch in [(1280, 800, False), (390, 844, True), (320, 640, True), (844, 390, True)]:
            page = b.new_page(viewport={"width": w, "height": h}, has_touch=touch, is_mobile=touch)
            errors = watch(page)
            page.goto(APP.as_uri())
            ready(page)
            playback(page, data["stages"], errors)
            sandbox(page, touch)
            dialogs(page, data, errors)
            page.close()
            print(f"{w}x{h} OK: 30 results, camera, controls, sandbox, comparison and CSV", flush=True)
        b.close()


if __name__ == "__main__":
    main()
