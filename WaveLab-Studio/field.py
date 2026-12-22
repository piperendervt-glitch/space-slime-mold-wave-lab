"""Bundle the complex y=0 slice and matching force integrals from em/test_wave.py."""
from pathlib import Path
import base64
import csv
import json
import numpy as np


def pack(home):
    root = Path(home) / 'checks'
    bench = json.loads((root / 'benchmark.json').read_text(encoding='utf-8-sig'))
    # The 72-cycle solve is run last and replaces the 52-cycle npz files.
    with (root / 'maxwell.csv').open(encoding='utf-8-sig', newline='') as stream:
        table = {row['body']: row for row in csv.DictReader(stream)
                 if float(row['dx_mm']) == .2 and int(row['cycles']) == 72
                 and float(row['sponge_mm']) == 5.6 and int(row['steps_per_period']) == 45}
    out = {}
    peak = 0.
    for name in ('empty', 'before', 'after'):
        with np.load(root / (name + '-field.npz'), allow_pickle=False) as data:
            ey, x, z = data['Ey'], data['x'], data['z']
        assert ey.shape == (69, 141) and np.all(np.isfinite(ey))
        assert np.allclose(x, np.linspace(-28., 28., 141))
        assert np.allclose(z, np.linspace(-7.2, 20., 69))
        raw = np.asarray(ey, dtype='<c8').tobytes(order='C')
        if name == 'empty':
            reference = ey
            # The vacuum wave propagates towards +Z under Re(U exp(+i phase)).
            assert np.angle(ey[1, 70] / ey[0, 70]) < 0
        peak = max(peak, float(np.max(abs(ey))), float(np.max(abs(ey - reference))))
        values = {k: float(table[name][k]) for k in
                  ('Fx', 'Fy', 'Fz', 'abs_W', 'box_nN', 'window_nN')}
        assert all(np.isfinite(v) for v in values.values())
        # The center plane is a boundary. Use both neighboring cell rows.
        profiles = []
        if name != 'empty':
            relief = np.array(bench['h' if name == 'before' else 'best'])
            relief = relief.reshape(2, 4, 4, 4, 4).transpose(0, 1, 3, 2, 4).reshape(2, 16, 16)
            profiles = (.4 + 3.2 * relief[:, 7:9, :]).tolist()
        out[name] = dict(values, profiles=profiles, data=base64.b64encode(raw).decode('ascii'))
    return dict(planes=out, width=len(x), height=len(z), peak=peak)
