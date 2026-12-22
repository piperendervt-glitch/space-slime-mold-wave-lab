"""Offline playback, controls, CSV and projection checks. Requires Python Playwright + Chromium."""
import csv
import json
import os
from pathlib import Path
import re

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
APP = ROOT / "LUNA60-Formation.html"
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
    return frame.evaluate("window.formation.state()")


def ready(frame):
    frame.wait_for_function("!!window.formation")
    frame.evaluate("document.fonts.ready.then(()=>window.formation.play(false))")


def clean(page, errors):
    assert not errors, errors
    assert not re.search(r"NaN|undefined|Infinity", page.inner_text("body"))
    diff = page.evaluate("document.documentElement.scrollWidth - innerWidth")
    assert diff <= 2, (page.viewport_size, diff)
    assert page.evaluate("Array.from(document.querySelectorAll('#stage button')).every(b=>b.scrollWidth<=b.clientWidth+1)")


def verify_end(frame, case):
    end = case["frames"][-1]
    current = state(frame)
    assert current["fraction"] == 1 and not current["playing"], current
    assert current["count"] == sum(end["alive"]) and current["links"] == len(end["links"]), current
    assert current["value"] == float(frame.get_attribute("#value", "data-raw")) == end["value"]
    solar = current["stage"] >= 16
    prefix = "総合 " if solar else "最終 "
    assert frame.text_content("#result") == prefix + ("成功" if case["passed"] else "失敗")
    if solar:
        for key in ("radial", "along", "spread"):
            assert current[key] == float(frame.get_attribute("#" + key, "data-raw")) == end[key]
        assert current["coherent"] == end["coherent"]
        assert current["guide"] == end.get("guide", -1)
        for key in ("orbitOK", "groupOK"):
            assert frame.text_content("#" + key) == ("最終 成功" if case[key] else "最終 失敗")
    assert frame.text_content("#reason") == case["reason"]


def playback(page, stages, errors):
    for stage in stages:
        for k, case in enumerate(stage["cases"]):
            page.evaluate("""([id,k])=>{
                formation.select(id,k);
                formation.seek(.5);
                if(id >= 16){
                    formation.global(true);
                    formation.seek(.75);
                    formation.view('local');
                    formation.global(false)
                }
                formation.seek(1)
            }""", [stage["id"], k])
            verify_end(page, case)
            clean(page, errors)
    page.click("#global")
    assert state(page)["global"]
    page.click("#up")
    assert state(page)["tilt"] == 90
    page.click("#global")
    page.click("#local")
    assert state(page)["view"] == "local"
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
    page.wait_for_function("formation.state().zoom>1")
    page.locator("#scrub").press("Home")
    assert state(page)["fraction"] == 0
    page.click("#play")
    page.wait_for_function("formation.state().playing && formation.state().fraction>0")
    page.click("#play")
    assert not state(page)["playing"]
    page.click("#chart")
    assert .2 < state(page)["fraction"] < .7
    clean(page, errors)


def views(page, touch, stage):
    def press(selector):
        button = page.locator(selector)
        button.tap() if touch else button.click()

    press('#stage [data-id="11"]')
    assert not page.is_visible("#views")
    assert state(page)["view"] == "local"
    for number, end_guide in [(22, 5), (23, -1), (24, 6)]:
        press(f'#stage [data-id="{number}"]')
        press('#local')
        page.evaluate("formation.seek(89/730.5)")
        assert state(page)["guide"] == 5 and page.text_content("#guideId") == "測位 06"
        if number > 22:
            page.evaluate("formation.seek(90/730.5)")
            assert state(page)["guide"] == -1 and state(page)["count"] == 11
        page.evaluate("formation.seek((90*86400+300)/63115200)")
        expected = "測位なし" if end_guide < 0 else f"測位 {end_guide+1:02}"
        assert state(page)["guide"] == end_guide and page.text_content("#guideId") == expected
        if number > 22:
            press("#focus")
            assert state(page)["focused"] and state(page)["count"] == 11
            press("#focus")
            assert not state(page)["focused"]
    press(f'#stage [data-id="{stage["id"]}"]')
    assert state(page)["view"] == "offset"
    page.evaluate("formation.seek(.74)")
    for button, role in [("#global", "orbit"), ("#local", "local"), ("#offset", "offset")]:
        press(button)
        press(f'#modes [data-mode="1"]')
        s = state(page)
        assert s["caseIndex"] == 1 and s["view"] == role and s["fraction"] == .74, s
        press(f'#modes [data-mode="2"]')
    page.evaluate("formation.seek(1)")
    verify_end(page, stage["cases"][2])


def dialogs(page, data, errors):
    page.click("#details")
    stage = next(s for s in data["stages"] if s["id"] == state(page)["stage"])
    assert page.text_content("#rules") == stage["criterion"]
    clean(page, errors)
    with page.expect_download() as export:
        page.click("#save")
    with export.value.path().open(encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        for frame in stage["cases"][2]["frames"]:
            for i, pos in enumerate(frame["p"]):
                row = next(reader)
                assert int(row["node"]) == i + 1 and bool(int(row["alive"])) == frame["alive"][i]
                assert [float(row[axis]) for axis in ("x_m", "y_m", "z_m")] == pos
                assert float(row["seconds"]) == frame["t"] and float(row["value"]) == frame["value"]
                for key in ("radial", "along"):
                    assert float(row[key+"_km"]) == frame[key]
                neighbors = sorted(b if a == i else a for a, b in frame["links"] if i in (a, b))
                assert sorted(int(n) - 1 for n in row["neighbors"].split()) == neighbors
        assert next(reader, None) is None
    page.click("#close")
    page.click("#compare")
    results = page.locator("#scores [data-pass]").evaluate_all("bs=>bs.map(b=>b.dataset.pass==='true')")
    assert results == [c["passed"] for s in data["stages"] for c in s["cases"]]
    page.locator("#scores button").nth(7).click()
    assert state(page)["stage"] == 13 and state(page)["caseIndex"] == 1
    clean(page, errors)


def main():
    data = json.loads(RESULTS.read_text(encoding="utf-8"))
    assert [s["code"] for s in data["stages"]] == [f"SW{i}" for i in range(11, 16)] + [
        "SW16"+letter for letter in "ABCDEFGHIJ"]
    assert all([c["mode"] for c in s["cases"]] == ["off", "passive", "active"] for s in data["stages"])
    assert all(c["frames"][-1]["t"] == 315576000 for c in data["stages"][-1]["cases"])
    with sync_playwright() as pw:
        b = browser(pw)
        for w, h, touch in [(1280, 800, False), (390, 844, True), (320, 640, True), (844, 390, True)]:
            page = b.new_page(viewport={"width": w, "height": h}, has_touch=touch, is_mobile=touch)
            errors = watch(page)
            page.goto(APP.as_uri())
            ready(page)
            playback(page, data["stages"], errors)
            views(page, touch, data["stages"][-1])
            dialogs(page, data, errors)
            page.close()
            print(f"{w}x{h} OK: 45 results, camera, controls, projections, comparison and CSV", flush=True)
        b.close()


if __name__ == "__main__":
    main()
