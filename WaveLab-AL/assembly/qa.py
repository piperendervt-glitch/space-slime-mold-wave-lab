"""Offline Chromium regression test for the standalone and embedded SW29 workbench."""
import argparse
import csv
import math
import os
from pathlib import Path
import re
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
APP = ROOT / "LUNA60-Assembly.html"
STUDIO = ROOT.parents[1] / "WaveLab-Studio" / "LUNA60-Studio.html"
PANELS = dict(plate=1, edge2=2, cross2=2, corner3=3, cross3=3, cube=6)


def browser(pw):
    chrome = Path(os.environ.get("CHROME_BIN", "C:/Program Files/Google/Chrome/Application/chrome.exe"))
    return pw.chromium.launch(executable_path=str(chrome) if chrome.is_file() else None,
                              headless=True, args=["--disable-background-timer-throttling"])


def state(frame):
    return frame.evaluate("window.assembly.state()")


def ready(frame):
    frame.wait_for_function("!!window.assembly")
    frame.evaluate("document.fonts.ready.then(()=>assembly.play(false))")
    assert frame.is_hidden("#notice"), frame.text_content("#notice")
    assert frame.locator("#model").evaluate("c=>c.width>100&&c.height>100&&!!c.getContext('webgl2')")


def clean(frame, errors):
    assert not errors, errors
    assert not re.search(r"NaN|undefined|Infinity", frame.inner_text("body"))
    assert frame.evaluate("document.documentElement.scrollWidth-innerWidth") <= 2


def close_to(actual, expected, tol=1.e-10):
    assert math.isclose(actual, float(expected), abs_tol=tol, rel_tol=tol), (actual, expected)


def check_endpoint(frame, shape, trials):
    frame.locator("#scrub").press("End")
    sample = state(frame)
    assert sample["clock"] == 300 and not sample["playing"]
    assert sample["current"] == shape and sample["beam"] == [0, 0, 1]
    assert sample["free"] and sample["flux"] == 1361 and sample["rho"] == .65
    trial = trials[shape]
    for key, prefix, axes in (("p", "p_m_", "xyz"), ("v", "v_m_s_", "xyz"),
                              ("q", "q_", "xyzw"), ("omega", "omega_rad_s_", "xyz")):
        for axis, actual in zip(axes, sample["present"][key], strict=True):
            close_to(actual, trial[prefix + axis])
    if shape == "edge2":
        close_to(sample["torque"][1], 51.38565, 1.e-6)
        assert sample["present"]["omega"][1] < 0
        assert "51.34°" in frame.inner_text("#rotation")
        assert frame.inner_text("#stage") == "回転中"
    return sample


def check_download(page):
    with page.expect_download() as event:
        page.click("#save")
    assert event.value.suggested_filename == "SW29-edge2.csv"
    with event.value.path().open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == 151
    for step, row in enumerate(rows):
        assert row["shape"] == "edge2" and int(row["seconds"]) == 2*step
        assert [float(row["beam_"+k]) for k in "xyz"] == [0., 0., 1.]
        assert row["free"] == "1" and float(row["rho"]) == .65 and float(row["flux_W_m2"]) == 1361
        close_to(float(row["input_W"]), float(row["heat_W"])+float(row["escape_W"]))
        close_to(sum(float(row["q"+k])**2 for k in "xyzw"), 1.)
    with (ROOT/"dynamic-tracks.csv").open(encoding="utf-8-sig", newline="") as f:
        reference = [r for r in csv.DictReader(f) if r["id"] == "edge2"
                     and r["duration_s"] == "300" and r["beam_z"] == "1"]
    assert len(reference) >= 31
    for r in reference:
        row = rows[int(r["t_s"])//2]
        assert float(row["seconds"]) == float(r["t_s"])
        for axis in "xyz":
            for key, source in [(axis+"_m", "p_m_"+axis), ("v"+axis+"_m_s", "v_m_s_"+axis),
                                ("f"+axis+"_nN", "F_nN_"+axis), ("t"+axis+"_nN_mm", "tau_nNmm_"+axis),
                                ("omega_"+axis, "omega_rad_s_"+axis)]:
                close_to(float(row[key]), r[source])
        close_to(float(row["input_W"]), r["in_W"])
    assert float(rows[0]["ty_nN_mm"]) < 0 < float(rows[-1]["ty_nN_mm"])


def check_sizes(page, press):
    press("#pick-edge2")
    press("#normal")
    press("#size")
    for mm, grams in [(25, 2.5), (25, 1.25), (12.5, .625), (50, 10)]:
        button = f'#dimensions button[data-g="{grams}"]'
        press(button)
        assert page.get_attribute(button, 'aria-pressed') == "true"
        sample = state(page)
        assert sample["sideMM"] == mm and sample["panelG"] == grams and sample["grams"] == 2*grams
        expected = 1361 * (mm/1000)**2
        close_to(sample["power"], expected)
        close_to(sample["force"][2], expected*1.65e9/299792458)
        close_to(sample["torque"][1], -sample["force"][2]*mm/4)
    page.fill("#sideMM", "0")
    press("#prefs [data-close]")
    assert page.is_visible("#prefs") and state(page)["sideMM"] == 50
    page.fill("#sideMM", "18.25")
    page.fill("#panelG", "0.813")
    assert state(page)["sideMM"] == 18.25 and state(page)["grams"] == 1.626
    assert page.locator('#dimensions [aria-pressed=true]').count() == 0
    press('#dimensions button[data-g="1.25"]')
    press("#prefs [data-close]")
    press("#compare")
    for shape, count in PANELS.items():
        labels = page.locator(f'#compareRows tr[data-id="{shape}"] td').all_text_contents()
        close_to(float(labels[1]), count*1.25)
        close_to(float(labels[2]), 1361*.025**2, .00051)
    press('#compareRows tr[data-id="edge2"] button')
    assert "25 mm" in page.inner_text("#size")
    # Export without starting playback. Check actual SI inputs and final attitude.
    with page.expect_download() as event:
        press("#save")
    with event.value.path().open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == 151
    for key, value in dict(side_m=.025, panel_kg=.00125, body_kg=.0025, integration_step_s=1).items():
        close_to(float(rows[-1][key]), value)
    close_to(float(rows[-1]["z_m"]), .08109985582860794)
    page.locator("#scrub").press("End")
    close_to(state(page)["present"]["p"][2], rows[-1]["z_m"])
    assert "88.59°" in page.inner_text("#rotation")
    press("#settings")
    press("#free")
    page.evaluate("assembly.seek(300)")
    close_to(state(page)["present"]["p"][2], 1361*.025**2*1.65/299792458/.0025*300**2/2)
    press("#factory")
    press("#prefs [data-close]")
    assert state(page)["sideMM"] == 50 and state(page)["panelG"] == 10 and state(page)["clock"] == 0


def standalone(page, press, trials, errors):
    page.goto(APP.as_uri())
    ready(page)
    press("#normal")
    for shape, count in PANELS.items():
        press("#pick-"+shape)
        assert state(page)["clock"] == 0
        assert page.locator("#faces .item").count() == count
        assert page.is_disabled("#split") == (count == 1)
        assert page.get_attribute("#pick-"+shape, "aria-pressed") == "true"
        close_to(state(page)["power"], 1361*.05**2)
        check_endpoint(page, shape, trials)
        clean(page, errors)
    press("#compare")
    page.locator("#ranking").wait_for(state="visible")
    assert page.locator("#compareRows tr").count() == len(PANELS)
    for shape, count in PANELS.items():
        labels = page.locator(f'#compareRows tr[data-id="{shape}"] td').all_text_contents()
        assert float(labels[1]) == 10*count
        assert abs(float(labels[2]) - 3.4025) <= .00051
        if shape == "cube":
            assert abs(float(labels[4])) < .001
    press('#compareRows tr[data-id="edge2"] button')
    assert page.is_hidden("#ranking") and state(page)["current"] == "edge2"
    close_to(state(page)["torque"][1], -234.0838, 1.e-6)
    check_endpoint(page, "edge2", trials)
    check_download(page)
    before = state(page)
    for toggle in ("split", "rays", "force", "ghost"):
        button = "#"+toggle
        old = page.get_attribute(button, "aria-pressed")
        press(button)
        assert page.get_attribute(button, "aria-pressed") != old
        if toggle == "split":
            assert page.inner_text("#stage") == "分解表示"
        press(button)
        assert state(page) == before, toggle
    press("#side")
    assert state(page)["pitch"] == 0
    press("#top")
    assert state(page)["pitch"] > 89
    press("#home")
    assert state(page)["pitch"] == before["pitch"]
    check_sizes(page, press)
    press("#pick-plate")
    press("#horiz")
    close_to(state(page)["power"], 0.)
    press("#normal")
    press("#flip")
    assert state(page)["force"][2] < 0
    press("#diag")
    for d in state(page)["beam"]:
        close_to(d, -1/math.sqrt(3))
    press("#tilt")
    for slider in ("#phi", "#theta"):
        page.locator(slider).press("End")
        assert page.input_value(slider) == "360"
    close_to(state(page)["beam"][2], 1.)
    press("#pick-edge2")
    press("#normal")
    press("#settings")
    page.locator("#flux").press("Home")
    assert not state(page)["power"]
    page.evaluate("assembly.seek(300)")
    assert state(page)["present"]["p"] == [0, 0, 0]
    press("#factory")
    page.locator("#rho").press("Home")
    assert state(page)["rho"] == 0.
    press("#factory")
    press("#free")
    press("#prefs [data-close]")
    press("#normal")
    page.locator("#scrub").press("End")
    held = state(page)
    assert not held["free"] and held["present"]["q"] == [0, 0, 0, 1]
    close_to(held["present"]["p"][0], 0.)
    close_to(held["present"]["p"][2], 1361*.05**2*1.65/299792458/.020*300**2/2)
    press("#reset")
    press("#play")
    page.wait_for_function("assembly.state().playing && assembly.state().clock>0")
    press("#play")
    assert not state(page)["playing"]
    clean(page, errors)


def embedded(page, press, trials, errors):
    page.goto(STUDIO.as_uri())
    press("#presetOpen")
    press("#prAssembly")
    frame = page.locator("#prSunModal iframe").element_handle().content_frame()
    ready(frame)
    frame.click("#pick-edge2")
    frame.click("#normal")
    check_endpoint(frame, "edge2", trials)
    clean(frame, errors)
    press("#prSunModal>button")
    page.wait_for_selector("#prSunModal", state="detached")
    assert page.is_visible("#flightDialog")
    press("#sfClose")
    assert not errors, errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--standalone", action="store_true", help="Only test the local assembly viewer")
    options = parser.parse_args()
    with (ROOT/"dynamic-trials.csv").open(encoding="utf-8-sig", newline="") as f:
        trials = {r["id"]: r for r in csv.DictReader(f) if r["beam_z"] == "1" and r["duration_s"] == "300"}
    assert set(trials) == set(PANELS)
    with sync_playwright() as pw:
        b = browser(pw)
        try:
            for w,h,touch in [(1280,800,False), (390,844,True)]:
                for test in ([standalone] if options.standalone else [standalone,embedded]):
                    page = b.new_page(viewport={"width":w,"height":h}, has_touch=touch, is_mobile=touch)
                    errors = []
                    page.set_default_timeout(15000)
                    page.on("pageerror",lambda e: errors.append(str(e)))
                    page.on("console",lambda m: errors.append(m.text) if m.type=="error" else None)
                    page.on("request",lambda r: errors.append(r.url) if r.url.startswith(("http:", "https:")) else None)
                    test(page, page.tap if touch else page.click, trials, errors)
                    page.close()
                    assert not errors, errors
                    print(f"PASS SW29 {test.__name__} {w}x{h}",flush=True)
        finally:
            b.close()


if __name__ == "__main__":
    main()
