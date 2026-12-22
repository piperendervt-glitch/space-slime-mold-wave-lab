"""Embed the simulated trajectories in a self-contained, offline HTML viewer."""
from pathlib import Path
import json

HERE = Path(__file__).resolve().parent


def build(source=HERE / "results.json", destination=HERE / "LUNA60-Solar.html"):
    data = json.loads(source.read_text(encoding="utf-8"))
    stages = data["stages"]
    if [s["id"] for s in stages] != list(range(9, 15)):
        raise ValueError("Expected AL9–AL14 in order")
    names = [c["name"] for c in stages[0]["cases"]]
    for s in stages:
        if not names or names != [c["name"] for c in s["cases"]]:
            raise ValueError("Paired comparisons require the same case order")
        for c in s["cases"]:
            arr = c["samples"]
            if (len(arr) < 2 or any(len(row) != 10 for row in arr)
                    or any(a[0] >= b[0] for a, b in zip(arr, arr[1:]))):
                raise ValueError((s["id"], c["name"], "invalid timeline"))
    # Escape markup so a label never closes the data element.
    text = json.dumps(data, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
    text = text.replace("<", r"\u003c")
    tmpl = (HERE / "viewer.in").read_text(encoding="utf-8")
    if tmpl.count("__SOLAR_DATA__") != 1:
        raise ValueError("Missing embed point")
    destination.write_text(tmpl.replace("__SOLAR_DATA__", text), encoding="utf-8", newline="\n")
    print(destination.name, destination.stat().st_size, "bytes")


if __name__ == "__main__":
    build()
