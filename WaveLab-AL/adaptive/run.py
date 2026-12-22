"""Recreate the SW37–44 snapshots in order. Never mutate the trained parent."""
import argparse
import hashlib
import tempfile
from pathlib import Path
import build
import core, maneuver, scale_up, collective, learn, orbit
assert build.APP=='LUNA60-Adaptive.html'
ROOT=core.ROOT

def run(out):
    out=Path(out).resolve()
    out.mkdir(parents=True,exist_ok=False)
    stages=[]
    for i in (37,38,39):stages+=maneuver.run(out,i)
    stages+=scale_up.run(out)
    for i in (41,42):stages+=collective.run(out,i)
    stages+=learn.run(out)
    stages+=orbit.run(out)
    assert [s['id'] for s in stages]==list(range(37,45))
    core.partial(stages,out)
    build.build(out)
    assert hashlib.sha256(core.POLICY_FILE.read_bytes()).hexdigest()==core.PARENT_HASH

def verify(folder):
    expected={p.name for p in ROOT.iterdir() if p.suffix in {'.csv','.json','.html'}}
    assert expected=={p.name for p in folder.iterdir()}
    changed=[name for name in sorted(expected) if (ROOT/name).read_bytes()!=(folder/name).read_bytes()]
    assert not changed,changed
    print(len(expected),'matching products')

if __name__=='__main__':
    ap=argparse.ArgumentParser()
    mode=ap.add_mutually_exclusive_group(required=True)
    mode.add_argument('--out',type=Path)
    mode.add_argument('--check',action='store_true')
    args=ap.parse_args()
    if args.check:
        with tempfile.TemporaryDirectory() as t:
            dest=Path(t)/'adaptive'
            run(dest)
            verify(dest)
    else:run(args.out)
