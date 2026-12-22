"""Embed the SW37–44 records and renderer into one dependency-free viewer."""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
APP = "LUNA60-Adaptive.html"


def build(out=ROOT):
    out = Path(out)
    raw = (out/"records.json").read_text(encoding="utf-8").strip()
    data = json.loads(raw)
    assert data["stages"] and all(s["cases"] for s in data["stages"])
    for stage in data["stages"]:
        for case in stage["cases"]:
            frames = case["frames"]
            assert frames and frames[0]["t"] == 0
            assert all(a["t"] < b["t"] for a,b in zip(frames,frames[1:]))
            assert all(len(f["p"]) == len(frames[0]["p"]) for f in frames)
    template = (ROOT/"viewer.in").read_text(encoding="utf-8")
    for name in ("primitives", "controls"):
        tag = "__"+name.upper()+"__"
        assert template.count(tag) == 1
        source = (ROOT/(name+".js")).read_text(encoding="utf-8")
        assert "</script" not in source.lower()
        template = template.replace(tag, source.strip())
    assert template.count("__RECORDS__") == 1
    target = out / APP
    target.write_text(template.replace("__RECORDS__", raw.replace("<", r"\u003c")),
                      encoding="utf-8", newline="\n")
    print(target.name, target.stat().st_size, "bytes", flush=True)
    return target


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT, help="Folder with records.json")
    build(parser.parse_args().out)
