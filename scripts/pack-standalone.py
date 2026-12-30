"""Package just the offline player and its bundled public demo."""
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parent.parent
standalone = root / 'standalone'
version = json.loads((root / 'package.json').read_text(encoding='utf-8'))['version']
names = {
    'index.html', 'demo.js', 'demo.css', 'poster.jpg', 'sample.mp4',
    'icon.png', 'logo-dark.png', 'logo-light.png', 'a5fx-player.js',
    'a5fx-player.full.js', 'a5fx-subtitles.js', 'THIRD-PARTY.txt', 'LICENSE',
}
if {p.name for p in standalone.iterdir() if p.name != '.DS_Store'} != names:
    raise SystemExit('Unexpected standalone contents. Check the build before packaging.')
target = root / 'artifacts' / f'A5FX-Player-Web-{version}-standalone.zip'
target.parent.mkdir(exist_ok=True)
with ZipFile(target, 'w', compression=ZIP_DEFLATED) as archive:
    for name in sorted(names):
        source = standalone / name
        if source.is_symlink() or not source.is_file():
            raise SystemExit(f'Expected regular file: {name}')
        archive.write(source, 'standalone/' + name)
with ZipFile(target) as archive:
    if archive.testzip() or set(archive.namelist()) != {'standalone/' + n for n in names}:
        raise SystemExit('ZIP validation failed')
print(target.name, target.stat().st_size, 'bytes')
