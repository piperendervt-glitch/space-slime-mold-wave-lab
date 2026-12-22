"""Build each playable snapshot in a disposable directory. No network or GPU."""
from pathlib import Path
import os, shutil, subprocess, sys, tempfile, hashlib
ROOT = Path(__file__).resolve().parent
ENV = dict(os.environ, PYTHONUTF8='1', PYTHONDONTWRITEBYTECODE='1')
def digest(f):
    return hashlib.sha256(f.read_bytes()).hexdigest()
def call(folder, *cmd):
    result = subprocess.check_output(cmd, cwd=folder, env=ENV)
    print(folder.name, cmd[-1], 'OK', flush=True)
    return result
def check(folder, html):
    # Reference outputs were made on Windows. Ignore LF/CRLF for HTML only.
    ref = (folder / html).read_bytes().replace(b'\r\n', b'\n')
    call(folder, sys.executable, 'build.py')
    assert (folder / html).read_bytes().replace(b'\r\n', b'\n') == ref, html
with tempfile.TemporaryDirectory(prefix='wave-lab-') as tmp:
    w = Path(tmp)
    for name in ['WaveLab-AL','WaveLab-Flight','WaveLab-Orbit','WaveLab-Studio']:
        shutil.copytree(ROOT/name, w/name, ignore=shutil.ignore_patterns('__pycache__','*.mp4'))
    al, studio = w/'WaveLab-AL', w/'WaveLab-Studio'
    sun = al/'sunlab'
    check(sun,'LUNA60-Solar.html')
    call(sun,sys.executable,'optics_test.py')
    call(sun,sys.executable,'check.py')
    nursery = al/'nursery'
    check(nursery,'LUNA60-Nursery.html')
    call(nursery,sys.executable,'check.py')
    call(nursery,sys.executable,'gravity_test.py')
    swarm = al/'swarm'
    check(swarm,'LUNA60-Swarm.html')
    call(swarm,sys.executable,'check.py')
    formation = al/'formation'
    check(formation,'LUNA60-Formation.html')
    call(formation,sys.executable,'check.py')
    volume = al/'volume'
    check(volume,'LUNA60-Volume.html')
    call(volume,sys.executable,'check.py')
    spatial = al/'spatial'
    check(spatial,'LUNA60-Spatial.html')
    call(spatial,sys.executable,'check.py')
    assembly = al/'assembly'
    check(assembly,'LUNA60-Assembly.html')
    call(assembly,'node','sweep.cjs','--check')
    call(assembly,'node','dynamic-test.cjs','--check')
    call(assembly,'node','scale-test.cjs')
    compact = al/'compact'
    check(compact,'LUNA60-Compact.html')
    call(compact,sys.executable,'check.py')
    adaptive = al/'adaptive'
    check(adaptive,'LUNA60-Adaptive.html')
    call(adaptive,sys.executable,'check.py')
    clay = al/'clay'
    check(clay,'LUNA60-Clay.html')
    for test in ('swarm.test.cjs','plate.test.cjs','missions.test.cjs'):
        call(clay,'node',test)
    arena = al/'arena'
    check(arena, 'LUNA60-Arena.html')
    call(arena, 'node', 'model.test.cjs')
    call(arena, 'node', 'loomModel.test.cjs')
    call(arena, 'node', 'loomPhysics.test.cjs', '--check')
    call(arena, 'node', 'loomSearch.test.cjs', '--check')
    call(arena, 'node', 'loomForces.test.cjs')
    call(arena, 'node', 'loomLong.test.cjs', '--check')
    call(arena, 'node', 'loomSeries.test.cjs', '--check')
    call(arena, 'node', 'orbitSeries.test.cjs', '--check')
    call(arena, 'node', 'waveProbe.test.cjs', '--check')
    call(arena, 'node', 'fieldBank.cjs', '--check' if '--full' in sys.argv else '--quick')
    call(arena, 'node', 'fieldFlight.test.cjs', '--check')
    call(arena, 'node', 'mapNav.test.cjs', '--check')
    call(arena, 'node', 'arrayNav.test.cjs', '--check')
    call(arena, 'node', 'sunNav.test.cjs', '--check' if '--full' in sys.argv else '--quick')
    call(arena, 'node', 'evoFaces.test.cjs')
    call(arena, 'node', 'evoCore.test.cjs')
    call(arena, 'node', 'sunShapes.test.cjs')
    call(arena, 'node', 'sunFlight.test.cjs')
    call(arena, 'node', 'night097.test.cjs')
    call(arena, 'node', 'sunSpin.cjs', '--check')
    if '--full' in sys.argv:
        call(arena, 'node', 'sunSearch.cjs', '--check')
        call(arena, 'node', 'sunLong.cjs', '--check')
    call(arena, 'node', 'evoBench.test.cjs', '--check')
    call(arena, 'node', 'evoTriple.cjs', '--check')
    call(arena, 'node', 'evolution.cjs', '--check' if '--full' in sys.argv else '--quick')
    call(arena, 'node', 'loomFit.test.cjs', '--check')
    call(arena, 'node', 'starHoldout.cjs', '--check')
    call(arena, 'node', 'experiments.cjs', '--check')
    call(arena, 'node', 'school.test.cjs', '--check')
    for test in ('orbital.test.cjs', 'passive.cjs', 'traces.test.cjs', 'gradient.test.cjs',
                 'tether.test.cjs', 'chain-noise.cjs', 'bundle.test.cjs', 'calibration.cjs'):
        call(arena, 'node', test, '--check')
    lab = al/'legacy/WaveLab'
    for test in ['physics.test.cjs', 'mesh.test.cjs', 'direction.test.cjs', 'patterns.test.cjs', 'recoil.test.cjs', 'external.test.cjs', 'sketch.test.cjs', 'illumination.test.cjs', 'bench-motion.test.cjs', 'bench-presets.test.cjs']:
        call(lab, 'node', test)
    call(lab, 'node', 'recoil-bench.cjs', '--check')
    call(lab, 'node', 'external-bench.cjs', '--check')
    call(lab, 'node', 'bench-motion-bench.cjs', '--check')
    call(lab, 'node', 'design-search.cjs', '--check')
    direct = digest(lab/'LUNA60-External.html')
    check(lab, 'LUNA60-WaveLab.html')
    assert direct == digest(lab/'LUNA60-External.html')
    call(al,sys.executable,'verify.py')
    check(al, 'LUNA60-WaveLab-AL.html')
    for name in ('Flight', 'Orbit', 'Studio'):
        folder = w/('WaveLab-'+name)
        assert digest(folder/'base.html') == digest(ROOT/'WaveLab-AL/LUNA60-WaveLab-AL.html')
        check(folder,'LUNA60-'+name+'.html')
    for test in ['physics-world-tests.cjs','orbits.cjs','studio-core-tests.cjs','motion-core.test.cjs','motion-forecast.test.cjs','wave-flow-core.test.cjs']:
        call(studio, 'node', test)
    call(studio,'node','motion-586.cjs','--check')
    assert digest(studio/'checks/solar-optics.json') == digest(al/'results/optical.json')
    for test in ('earth-586','natural-controls','sunlight-orbit'):
        out = call(studio,'node', test+'.cjs')
        assert out == (studio/'checks'/(test+'.csv')).read_bytes(), test
    if '--full' in sys.argv:
        call(compact,sys.executable,'run.py','--check')
        call(adaptive,sys.executable,'run.py','--check')
        call(clay,sys.executable,'parity.py')
        spatial_repeat = w/'spatial-repeat'
        call(spatial,sys.executable,'run.py','--out',str(spatial_repeat))
        expected = {f.name for f in spatial.glob('*.csv')} | {'records.json','evolve-winner.json','LUNA60-Spatial.html'}
        assert {f.name for f in spatial_repeat.iterdir()}==expected, 'spatial file list'
        for fn in sorted(expected):
            assert digest(spatial/fn)==digest(spatial_repeat/fn), 'spatial '+fn
        reference = w/'assembly-repeat'
        call(assembly,sys.executable,'-c','import sys, reference; reference.run(sys.argv[1])',str(reference))
        assert digest(reference/'reference.csv') == digest(assembly/'reference.csv')
        volume_repeat = w/'volume-repeat'
        call(volume,sys.executable,'run.py','--out',str(volume_repeat))
        expected = {f.name for f in volume.glob('*.csv')} | {'results.json','LUNA60-Volume.html'}
        assert {f.name for f in volume_repeat.iterdir()}==expected, 'volume file list'
        for fn in sorted(expected):
            assert digest(volume/fn)==digest(volume_repeat/fn), 'volume '+fn
        learned = w/'retention-repeat'
        call(volume,sys.executable,'heritage.py','--out',str(learned))
        baseline = volume/'locked'/'split-01'
        for folder in (learned,baseline):
            assert all(f.is_file() for f in folder.iterdir())
        assert {f.name:digest(f) for f in learned.iterdir()} == {f.name:digest(f) for f in baseline.iterdir()}
        formation_repeat = w/'formation-repeat'
        call(formation,sys.executable,'run.py','--out',str(formation_repeat))
        expected = {f.name for f in formation.glob('*.csv')} | {'results.json','LUNA60-Formation.html'}
        assert {f.name for f in formation_repeat.iterdir()}==expected, 'formation file list'
        for fn in sorted(expected):
            assert digest(formation/fn)==digest(formation_repeat/fn), 'formation '+fn
        swarm_repeat = w/'swarm-repeat'
        call(swarm,sys.executable,'run.py','--out',str(swarm_repeat))
        expected = {f.name for f in swarm.glob('*.csv')} | {'results.json'}
        assert {f.name for f in swarm_repeat.iterdir()}==expected, 'swarm file list'
        for fn in sorted(expected):
            assert digest(swarm/fn)==digest(swarm_repeat/fn), 'swarm '+fn
        replay = w/'nursery-repeat'
        for task in ('train.py','audit.py','longevity.py'):
            call(nursery,sys.executable,task,'--out',str(replay))
        for fn in ('results.json','training.csv','trials.csv','retests.csv','refinement.csv','controls.csv','direct.csv','longevity.csv'):
            assert digest(nursery/fn)==digest(replay/fn), 'nursery '+fn
        call(sun,sys.executable,'optics_test.py','--train')
        fresh = w/'reproduced'
        call(sun,sys.executable,'study.py','--out',str(fresh))
        for fn in ('winners.json','training.csv','trials.csv','precision.csv','sensitivity.csv','crossing.csv','memory.csv','results.json'):
            assert digest(sun/fn)==digest(fresh/fn), 'solar study '+fn
        call(lab,'node','preset-motion.cjs','--check')
        for test in ('studio-experiments','screen','mass'):
            call(studio,'node', test+'.cjs')
        for fn in ('trials.json','benchmark.csv','mass.csv','trace.csv','random.csv'):
            rel = Path('WaveLab-Studio/checks') / ('studio-'+fn)
            assert digest(w/rel) == digest(ROOT/rel), fn
    if '--ui' in sys.argv:
        call(compact,sys.executable,'qa.py')
        call(compact,sys.executable,'studio_qa.py')
        call(clay,sys.executable,'qa.py')
        call(arena,sys.executable,'qa.py')
        call(arena,sys.executable,'qa_integration.py')
        call(arena,sys.executable,'qa_voyage.py')
        call(arena,sys.executable,'qa_strings.py')
        call(arena,sys.executable,'qa_loom.py')
        call(arena,sys.executable,'qa_trials.py')
        call(arena,sys.executable,'qa_fleet.py')
        call(arena,sys.executable,'qa_diagnosis.py')
        call(arena,sys.executable,'qa_orbit.py')
        call(arena,sys.executable,'qa_continuous.py')
        call(arena,sys.executable,'qa_slow.py')
        call(arena,sys.executable,'qa_field.py')
        call(arena,sys.executable,'qa_navigation.py')
        call(arena,sys.executable,'qa_evolution.py')
        call(arena,sys.executable,'qa_sunview.py')
        call(arena,sys.executable,'qa_loomSeries.py')
        call(adaptive,sys.executable,'qa.py')
        call(adaptive,sys.executable,'studio_qa.py')
        call(assembly,sys.executable,'qa.py')
        call(spatial,sys.executable,'qa.py')
        call(spatial,sys.executable,'studio_qa.py')
        call(volume,sys.executable,'qa.py')
        call(volume,sys.executable,'studio_qa.py')
        call(formation,sys.executable,'qa.py')
        call(formation,sys.executable,'studio_qa.py')
        call(swarm,sys.executable,'qa.py')
        call(swarm,sys.executable,'studio_qa.py')
        call(nursery,sys.executable,'qa.py')
        call(nursery,sys.executable,'studio_qa.py')
        call(sun,sys.executable,'qa.py')
        call(sun,sys.executable,'studio_qa.py')
        for test in ('vectors_qa.py','studio_qa.py','motion_qa.py','wave_flow_qa.py','recoil_qa.py','external_qa.py','bench_qa.py'):
            call(studio,sys.executable,test)
    print('PASS sixteen builds, arena learning and transfer, clay challenges, adaptive swarms, compact swarm learning, rigid assemblies, spatial and planar formation, swarm network and transfer, dynamics, conservation, and natural-light comparisons')
