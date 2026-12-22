"""Produce the self-contained, offline AL15–32 curriculum viewer."""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent


def build(source=HERE / "results.json", destination=HERE / "LUNA60-Nursery.html"):
    data = json.loads(source.read_text(encoding="utf-8"))
    if [s["id"] for s in data["stages"]] != list(range(15, 33)):
        raise ValueError("Expected AL15 through AL32")
    for stage in data["stages"]:
        if len(stage["retest"]) != stage["id"] - 14 or len(stage["cases"]) != 4:
            raise ValueError((stage["id"], "retest or case count"))
        for case in stage["cases"]:
            rows = case["samples"]
            if (len(rows) < 2 or any(len(row) != 14 for row in rows)
                    or any(a[0] >= b[0] for a, b in zip(rows, rows[1:]))):
                raise ValueError((stage["id"], case["name"], "invalid timeline"))
    text = json.dumps(data, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
    text = text.replace("<", r"\u003c")
    tmpl = (HERE / "viewer.in").read_text(encoding="utf-8")
    if tmpl.count("__RECORDS__") != 1:
        raise ValueError("Missing embed point")
    destination.write_text(tmpl.replace("__RECORDS__", text), encoding="utf-8", newline="\n")
    print(destination.name, destination.stat().st_size, "bytes")


if __name__ == "__main__":
    build()
