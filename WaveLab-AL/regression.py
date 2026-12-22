"""Replay the original browser tests against the integrated app, not just the standalone baseline."""
from pathlib import Path
import tempfile,shutil,subprocess,sys
base=Path('legacy/WaveLab')
with tempfile.TemporaryDirectory() as tmp:
 root=Path(tmp)
 shutil.copyfile('LUNA60-WaveLab-AL.html',root/'LUNA60-WaveLab.html')
 for k in ['test-ui.py','test-scenarios.py']:
  code=(base/k).read_text(encoding='utf8')
  code=code.replace('page.goto(HTML.as_uri())',"page.goto(HTML.as_uri());page.click('#toWave')").replace("pg.goto((H/'LUNA60-WaveLab.html').as_uri())","pg.goto((H/'LUNA60-WaveLab.html').as_uri());pg.click('#toWave')")
  (root/k).write_text(code,encoding='utf8')
  subprocess.run([sys.executable,k],cwd=root,check=True)
print('PASS original Wave Design suite integrated')
