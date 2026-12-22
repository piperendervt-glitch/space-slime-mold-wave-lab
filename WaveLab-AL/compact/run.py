"""Execute each independent stage in order, preserving the published snapshots."""
from pathlib import Path
import argparse, tempfile, hashlib
import bench, audit, team, heliocentric, school, build

ROOT=Path(__file__).resolve().parent

def run(out):
    out=Path(out).resolve()
    out.mkdir(parents=True,exist_ok=False)
    stages=[bench.scale(out),bench.banks(out),bench.train(out),bench.recovery(out)]
    audit.run(out,out)
    stages+=team.run(out)
    stages+=heliocentric.run(out)
    stages+=school.run(out)
    assert [s['id'] for s in stages]==list(range(30,37))
    bench.short(out,stages)
    build.build(out)

def verify(folder):
    expected={p.name for p in ROOT.iterdir() if p.suffix in {'.csv','.json','.html'}}
    assert expected=={p.name for p in folder.iterdir()}
    for name in sorted(expected):
        a,b=ROOT/name,folder/name
        assert hashlib.sha256(a.read_bytes()).digest()==hashlib.sha256(b.read_bytes()).digest(),name
    print(len(expected),'matching products')

if __name__=='__main__':
    ap=argparse.ArgumentParser()
    mode=ap.add_mutually_exclusive_group(required=True)
    mode.add_argument('--out',type=Path)
    mode.add_argument('--check',action='store_true')
    args=ap.parse_args()
    if args.check:
        with tempfile.TemporaryDirectory() as t:
            dest=Path(t)/'compact'
            run(dest)
            verify(dest)
    else:run(args.out)
